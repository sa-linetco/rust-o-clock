use std::time::Duration;

use reqwest::{Method, RequestBuilder, StatusCode};
use serde::{Deserialize, de::DeserializeOwned};
use serde_json::Value;

use crate::{
    credentials::Credentials,
    error::{Error, Result},
    models::{Customer, Entry, EntryChanges, NewEntry, Project, Service, User},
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
            // Clockodo verlangt "Anwendung;E-Mail eines technischen Kontakts".
            .header(
                "X-Clockodo-External-Application",
                format!("rust-o-clock;{}", self.credentials.user),
            )
    }

    async fn send<T: DeserializeOwned>(&self, request: RequestBuilder) -> Result<T> {
        let response = request.send().await?;
        let status = response.status();
        let body = response.bytes().await?;
        if status == StatusCode::UNAUTHORIZED {
            return Err(Error::Unauthorized);
        }
        if !status.is_success() {
            return Err(Error::Api(error_message(&body, status)));
        }
        serde_json::from_slice(&body).map_err(|e| {
            tracing::error!("unerwartete Antwort: {e}");
            Error::Api(format!("Unerwartete Antwort von Clockodo: {e}"))
        })
    }
}

/// Clockodo meldet Fehler je nach Endpunkt als `error` oder als Liste `errors`.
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
