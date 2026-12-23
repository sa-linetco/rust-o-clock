use std::{collections::HashMap, time::Duration};

use reqwest::{Method, RequestBuilder, StatusCode};
use serde::{Deserialize, de::DeserializeOwned};
use serde_json::Value;

use crate::{
    credentials::Credentials,
    error::{Error, Result},
    models::{
        Absence, AbsenceInput, Customer, DayBalance, Entry, EntryChanges, Holiday, NewEntry,
        Project, Service, TargetHours, User, WorkDay,
    },
};

#[cfg(test)]
mod tests;

pub const DEFAULT_URL: &str = "https://my.clockodo.com/api";

#[derive(Deserialize)]
struct Data<T> {
    data: T,
}

#[derive(Deserialize)]
struct Paging {
    current_page: u32,
    count_pages: u32,
}

#[derive(Deserialize)]
struct Page<T> {
    paging: Paging,
    #[serde(alias = "entries")]
    data: Vec<T>,
}

#[derive(Deserialize)]
struct EntryResponse {
    entry: Entry,
}

#[derive(Clone)]
pub struct Client {
    http: reqwest::Client,
    base_url: String,
    credentials: Credentials,
}

impl Client {
    pub fn new(base_url: &str, credentials: Credentials) -> Result<Self> {
        Ok(Self {
            http: reqwest::Client::builder()
                .timeout(Duration::from_secs(20))
                // Servers close idle connections after a while. Reusing one just as it is
                // closed fails the request, so idle connections are dropped well before that.
                .pool_idle_timeout(Duration::from_secs(15))
                .build()?,
            base_url: base_url.trim_end_matches('/').to_owned(),
            credentials,
        })
    }

    pub async fn me(&self) -> Result<User> {
        let response: Data<User> = self.send(self.request(Method::GET, "/v4/users/me")).await?;
        Ok(response.data)
    }

    pub async fn customers(&self) -> Result<Vec<Customer>> {
        self.all_pages("/v3/customers", &[]).await
    }

    pub async fn projects(&self) -> Result<Vec<Project>> {
        self.all_pages("/v4/projects", &[]).await
    }

    pub async fn services(&self) -> Result<Vec<Service>> {
        self.all_pages("/v4/services", &[]).await
    }

    pub async fn entries(&self, user_id: i64, since: &str, until: &str) -> Result<Vec<Entry>> {
        let user_id = user_id.to_string();
        self.all_pages(
            "/v2/entries",
            &[
                ("time_since", since),
                ("time_until", until),
                ("enhanced_list", "true"),
                ("filter[users_id]", &user_id),
            ],
        )
        .await
    }

    pub async fn create_entry(&self, entry: &NewEntry) -> Result<Entry> {
        let request = self.request(Method::POST, "/v2/entries").json(entry);
        Ok(self.send::<EntryResponse>(request).await?.entry)
    }

    pub async fn update_entry(&self, id: i64, changes: &EntryChanges) -> Result<Entry> {
        let request = self
            .request(Method::PUT, &format!("/v2/entries/{id}"))
            .json(changes);
        Ok(self.send::<EntryResponse>(request).await?.entry)
    }

    pub async fn delete_entry(&self, id: i64) -> Result<()> {
        self.send::<Value>(self.request(Method::DELETE, &format!("/v2/entries/{id}")))
            .await?;
        Ok(())
    }

    /// The user's own absences of all years and statuses
    pub async fn absences(&self, user_id: i64) -> Result<Vec<Absence>> {
        let list = async |scope| -> Result<Vec<Absence>> {
            let request = self
                .request(Method::GET, "/v4/absences")
                .query(&[("filter[users_id]", user_id)])
                .query(&[("scope", scope)]);
            Ok(self.send::<Data<_>>(request).await?.data)
        };
        let mut absences = list("viewableAbsences").await?;
        let manageable = list("manageableAbsences").await?;
        for absence in &mut absences {
            absence.manageable = manageable.iter().any(|m| m.id == absence.id);
        }
        Ok(absences)
    }

    pub async fn create_absence(&self, absence: &AbsenceInput) -> Result<Absence> {
        let request = self.request(Method::POST, "/v4/absences").json(absence);
        Ok(self.send::<Data<_>>(request).await?.data)
    }

    pub async fn update_absence(&self, id: i64, absence: &AbsenceInput) -> Result<Absence> {
        let request = self
            .request(Method::PUT, &format!("/v4/absences/{id}"))
            .json(absence);
        Ok(self.send::<Data<_>>(request).await?.data)
    }

    /// Clockodo only deletes what is neither requested nor approved. So the request (4) or the
    /// approval (3) is withdrawn first. Users who can approve cannot withdraw a request, only
    /// decline it (2).
    pub async fn remove_absence(&self, id: i64) -> Result<()> {
        let path = format!("/v4/absences/{id}");
        let current: Data<Absence> = self.send(self.request(Method::GET, &path)).await?;
        let withdrawals: &[i64] = match current.data.status {
            0 => &[4, 2],
            1 => &[3],
            _ => &[],
        };
        let mut withdrawn = Ok(());
        for status in withdrawals {
            let request = self
                .request(Method::PUT, &path)
                .json(&serde_json::json!({ "status": status }));
            withdrawn = self.send::<Value>(request).await.map(|_| ());
            if withdrawn.is_ok() {
                break;
            }
        }
        withdrawn?;
        match self
            .send::<Value>(self.request(Method::DELETE, &path))
            .await
        {
            // It is withdrawn already, but not everyone may remove it completely.
            Err(Error::Api(message)) if !withdrawals.is_empty() => {
                tracing::warn!("absence withdrawn but not deleted: {message}");
                Ok(())
            }
            result => result.map(|_| ()),
        }
    }

    pub async fn target_hours(&self, user_id: i64) -> Result<Vec<TargetHours>> {
        #[derive(Deserialize)]
        struct Response {
            targethours: Vec<TargetHours>,
        }
        let request = self
            .request(Method::GET, "/targethours")
            .query(&[("users_id", user_id)]);
        Ok(self.send::<Response>(request).await?.targethours)
    }

    /// The user's daily overtime balance of a year, as Clockodo calculates it
    pub async fn day_balances(&self, user_id: i64, year: i32) -> Result<Vec<DayBalance>> {
        #[derive(Deserialize)]
        struct Day {
            date: String,
            diff: Option<f64>,
            hours: Option<f64>,
            #[serde(default)]
            count_absence: HashMap<String, f64>,
            count_reduction_used: Option<f64>,
        }
        #[derive(Deserialize)]
        struct Week {
            day_details: Option<Vec<Day>>,
        }
        #[derive(Deserialize)]
        struct Month {
            week_details: Option<Vec<Week>>,
        }
        #[derive(Deserialize)]
        struct Report {
            month_details: Option<Vec<Month>>,
        }
        #[derive(Deserialize)]
        struct Response {
            userreport: Report,
        }
        // Type 3 includes days. A week across two months may show up in both.
        let request = self
            .request(Method::GET, &format!("/userreports/{user_id}"))
            .query(&[("year", year), ("type", 3)]);
        let report = self.send::<Response>(request).await?.userreport;
        let mut days: Vec<DayBalance> = report
            .month_details
            .into_iter()
            .flatten()
            .flat_map(|month| month.week_details.into_iter().flatten())
            .flat_map(|week| week.day_details.into_iter().flatten())
            .map(|day| DayBalance {
                absent: day.count_absence.values().any(|&days| days > 0.0)
                    || day.count_reduction_used.is_some_and(|hours| hours > 0.0),
                date: day.date,
                diff: day.diff,
                hours: day.hours,
            })
            .collect();
        days.sort_by(|a, b| a.date.cmp(&b.date));
        days.dedup_by(|a, b| a.date == b.date);
        Ok(days)
    }

    /// Work time per day from `since` to `until`, both inclusive. Days without any are missing.
    pub async fn work_days(&self, user_id: i64, since: &str, until: &str) -> Result<Vec<WorkDay>> {
        #[derive(Deserialize)]
        struct Response {
            work_time_days: Vec<WorkDay>,
        }
        // A week fits on the first page, which holds 50 days.
        let request = self.request(Method::GET, "/v2/workTimes").query(&[
            ("date_since", since),
            ("date_until", until),
            ("users_id", &user_id.to_string()),
        ]);
        Ok(self.send::<Response>(request).await?.work_time_days)
    }

    pub async fn holidays(&self, user_id: i64, year: i32) -> Result<Vec<Holiday>> {
        #[derive(Deserialize)]
        struct UserDays {
            days: Vec<Holiday>,
        }
        // One user always fits on one page. This endpoint allows at most 100 per page.
        let request = self
            .request(Method::GET, "/v2/usersNonbusinessDays")
            .query(&[("filter[users_id]", user_id), ("year", year.into())]);
        let users = self.send::<Data<Vec<UserDays>>>(request).await?.data;
        Ok(users.into_iter().flat_map(|user| user.days).collect())
    }

    async fn all_pages<T: DeserializeOwned>(
        &self,
        path: &str,
        query: &[(&str, &str)],
    ) -> Result<Vec<T>> {
        let mut items = Vec::new();
        let mut page = 1;
        loop {
            let request = self
                .request(Method::GET, path)
                .query(query)
                .query(&[("items_per_page", 1000), ("page", page)]);
            let response: Page<T> = self.send(request).await?;
            items.extend(response.data);
            if response.paging.current_page >= response.paging.count_pages {
                return Ok(items);
            }
            page += 1;
        }
    }

    fn request(&self, method: Method, path: &str) -> RequestBuilder {
        self.http
            .request(method, format!("{}{path}", self.base_url))
            .header("X-ClockodoApiUser", &self.credentials.user)
            .header("X-ClockodoApiKey", &self.credentials.key)
            // Clockodo requires "application;email of a technical contact".
            .header(
                "X-Clockodo-External-Application",
                format!("rust-o-clock;{}", self.credentials.user),
            )
    }

    async fn send<T: DeserializeOwned>(&self, request: RequestBuilder) -> Result<T> {
        let request = request.build()?;
        // Reads can safely be sent again. Writes are not repeated, so a lost response can
        // never create an entry twice.
        let retry = (request.method() == Method::GET)
            .then(|| request.try_clone())
            .flatten();
        let response = match (self.http.execute(request).await, retry) {
            (Err(e), Some(retry)) if e.is_request() || e.is_connect() => {
                tracing::info!("retrying a read on a new connection: {e}");
                self.http.execute(retry).await?
            }
            (result, _) => result?,
        };
        let status = response.status();
        let body = response.bytes().await?;
        if status == StatusCode::UNAUTHORIZED {
            return Err(Error::Unauthorized);
        }
        if !status.is_success() {
            return Err(match error_type(&body).as_deref() {
                Some("AbsenceCollision") => Error::AbsenceCollision,
                _ => Error::Api(error_message(&body, status)),
            });
        }
        serde_json::from_slice(&body).map_err(|e| {
            tracing::error!("unerwartete Antwort: {e}");
            Error::Api(format!("unexpected response from Clockodo: {e}"))
        })
    }
}

fn error_type(body: &[u8]) -> Option<String> {
    let value: Value = serde_json::from_slice(body).ok()?;
    Some(value.pointer("/errors/0/type")?.as_str()?.to_owned())
}

/// Depending on the endpoint, Clockodo reports errors as `error` or as a list `errors`.
fn error_message(body: &[u8], status: StatusCode) -> String {
    serde_json::from_slice::<Value>(body)
        .ok()
        .and_then(|v| {
            v.pointer("/error/message")
                .or_else(|| v.pointer("/errors/0/message"))
                .and_then(Value::as_str)
                .map(str::to_owned)
        })
        .unwrap_or_else(|| format!("HTTP {status}"))
}
