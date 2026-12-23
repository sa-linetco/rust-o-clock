use serde_json::json;
use wiremock::{
    Mock, MockServer, ResponseTemplate,
    matchers::{body_json, header, method, path, query_param},
};

use super::*;

async fn setup() -> (MockServer, Client) {
    let server = MockServer::start().await;
    let credentials = Credentials {
        user: "a@example.com".into(),
        key: "geheim".into(),
    };
    let client = Client::new(&server.uri(), credentials).unwrap();
    (server, client)
}

fn entry(id: i64) -> Value {
    json!({
        "id": id, "type": 1, "customers_id": 1, "projects_id": null, "services_id": 2,
        "billable": 1, "text": null, "time_since": "2026-12-20T08:00:00Z",
        "time_until": "2026-12-20T09:00:00Z", "duration": 3600, "clocked": false
    })
}

#[tokio::test]
async fn sends_credentials() {
    let (server, client) = setup().await;
    Mock::given(path("/v4/users/me"))
        .and(header("X-ClockodoApiUser", "a@example.com"))
        .and(header("X-ClockodoApiKey", "geheim"))
        .and(header(
            "X-Clockodo-External-Application",
            "rust-o-clock;a@example.com",
        ))
        .respond_with(
            ResponseTemplate::new(200)
                .set_body_json(json!({"data": {"id": 7, "name": "A", "weekstart_monday": false}})),
        )
        .mount(&server)
        .await;
    let user = client.me().await.unwrap();
    assert_eq!((user.id, user.weekstart_monday), (7, false));
}

#[tokio::test]
async fn collects_all_pages_of_own_entries() {
    let (server, client) = setup().await;
    for page in 1..=2 {
        Mock::given(path("/v2/entries"))
            .and(query_param("filter[users_id]", "7"))
            .and(query_param("page", page.to_string()))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({
                "paging": {"current_page": page, "count_pages": 2}, "entries": [entry(page)]
            })))
            .mount(&server)
            .await;
    }
    let entries = client.entries(7, "a", "b").await.unwrap();
    assert_eq!(entries.iter().map(|e| e.id).collect::<Vec<_>>(), [1, 2]);
}

#[tokio::test]
async fn reads_running_and_lumpsum_entries() {
    let (server, client) = setup().await;
    let mut running = entry(1);
    running["time_until"] = Value::Null;
    running["duration"] = Value::Null;
    let lumpsum = json!({
        "id": 2, "type": 3, "customers_id": 1, "projects_id": 4, "billable": 2, "text": "x",
        "time_since": "2026-12-20T08:00:00Z", "time_until": null, "lumpsum_services_id": 5
    });
    Mock::given(path("/v2/entries"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "paging": {"current_page": 1, "count_pages": 1}, "entries": [running, lumpsum]
        })))
        .mount(&server)
        .await;
    let entries = client.entries(7, "a", "b").await.unwrap();
    assert_eq!(entries[0].duration, None);
    assert_eq!(entries[1].services_id, None);
}

#[tokio::test]
async fn update_sends_only_changes_and_can_clear_the_project() {
    let (server, client) = setup().await;
    Mock::given(method("PUT"))
        .and(path("/v2/entries/5"))
        .and(body_json(json!({"projects_id": null, "text": "neu"})))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({"entry": entry(5)})))
        .mount(&server)
        .await;
    let changes = serde_json::from_value(json!({"projects_id": null, "text": "neu"})).unwrap();
    assert_eq!(client.update_entry(5, &changes).await.unwrap().id, 5);
}

#[tokio::test]
async fn reports_errors() {
    let (server, client) = setup().await;
    Mock::given(path("/v4/users/me"))
        .respond_with(ResponseTemplate::new(401))
        .mount(&server)
        .await;
    Mock::given(path("/v2/entries/1"))
        .respond_with(
            ResponseTemplate::new(400).set_body_json(json!({"error": {"message": "Locked"}})),
        )
        .mount(&server)
        .await;
    assert!(matches!(client.me().await, Err(Error::Unauthorized)));
    assert_eq!(
        client.delete_entry(1).await.unwrap_err().to_string(),
        "Locked"
    );
    let offline = Client::new("http://127.0.0.1:1", client.credentials.clone()).unwrap();
    assert!(matches!(offline.me().await, Err(Error::Network(_))));
}

/// Answers the first request on each connection, then closes the connection as soon as the
/// next request arrives on it, like a server whose keep-alive timeout runs out at that moment.
async fn closing_server() -> String {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}", listener.local_addr().unwrap());
    tokio::spawn(async move {
        loop {
            let (mut socket, _) = listener.accept().await.unwrap();
            tokio::spawn(async move {
                let mut buffer = [0; 4096];
                let _ = socket.read(&mut buffer).await;
                let body = r#"{"data": {"id": 7, "name": "A"}}"#;
                let response = format!(
                    "HTTP/1.1 200 OK\r\ncontent-type: application/json\r\ncontent-length: {}\r\n\r\n{body}",
                    body.len()
                );
                socket.write_all(response.as_bytes()).await.unwrap();
                // Wait for the next request on this connection, then drop it unanswered.
                let _ = socket.read(&mut buffer).await;
            });
        }
    });
    url
}

#[tokio::test]
async fn retries_reads_when_the_server_closes_a_reused_connection() {
    let url = closing_server().await;
    let credentials = Credentials {
        user: "a@example.com".into(),
        key: "secret".into(),
    };
    let client = Client::new(&url, credentials).unwrap();
    for _ in 0..3 {
        assert_eq!(client.me().await.unwrap().id, 7);
    }
}

#[tokio::test]
async fn never_repeats_writes() {
    let url = closing_server().await;
    let credentials = Credentials {
        user: "a@example.com".into(),
        key: "secret".into(),
    };
    let client = Client::new(&url, credentials).unwrap();
    client.me().await.unwrap();
    // The server drops this request, so it fails instead of possibly being sent twice.
    let removed = client.delete_entry(1).await;
    assert!(matches!(removed, Err(Error::Network(_))));
}

#[tokio::test]
async fn reads_each_day_of_the_report_once() {
    let (server, client) = setup().await;
    let none = json!({"regular_holidays": 0, "sick_self": 0});
    let half_vacation = json!({"regular_holidays": 0.5, "sick_self": 0});
    // The week from Nov 30 to Dec 6 appears in both months. Future days have no diff at all.
    let week = json!({"day_details": [
        {"date": "2026-11-30", "target": 28800, "diff": 900, "hours": 29700,
         "count_absence": none, "count_reduction_used": null},
        {"date": "2026-12-01", "target": 28800, "diff": -5400, "hours": 23400,
         "count_absence": half_vacation, "count_reduction_used": null}
    ]});
    let report = json!({"userreport": {"month_details": [
        {"week_details": [week.clone()]},
        {"week_details": [week, {"day_details": [{"date": "2026-12-02", "target": 28800}]}]},
        {"week_details": null}
    ]}});
    Mock::given(path("/userreports/7"))
        .and(query_param("year", "2026"))
        .and(query_param("type", "3"))
        .respond_with(ResponseTemplate::new(200).set_body_json(report))
        .mount(&server)
        .await;
    let days = client.day_balances(7, 2026).await.unwrap();
    let read: Vec<_> = days
        .iter()
        .map(|d| (d.date.as_str(), d.diff, d.hours, d.absent))
        .collect();
    assert_eq!(
        read,
        [
            ("2026-11-30", Some(900.0), Some(29700.0), false),
            ("2026-12-01", Some(-5400.0), Some(23400.0), true),
            ("2026-12-02", None, None, false)
        ]
    );
}

#[tokio::test]
async fn reads_work_times_of_a_week() {
    let (server, client) = setup().await;
    let body = json!({"paging": {"items_per_page": 50, "current_page": 1, "count_pages": 1,
        "count_items": 1}, "work_time_days": [{"date": "2026-12-22", "users_id": 7, "offset": 0,
        "intervals": [{"time_since": "2026-12-22T07:00:00Z", "time_until": "2026-12-22T14:00:00Z"},
                      {"time_since": "2026-12-22T14:30:00Z", "time_until": null}]}]});
    Mock::given(path("/v2/workTimes"))
        .and(query_param("date_since", "2026-12-21"))
        .and(query_param("date_until", "2026-12-27"))
        .and(query_param("users_id", "7"))
        .respond_with(ResponseTemplate::new(200).set_body_json(body))
        .mount(&server)
        .await;
    let days = client
        .work_days(7, "2026-12-21", "2026-12-27")
        .await
        .unwrap();
    assert_eq!(days.len(), 1);
    assert_eq!(days[0].intervals.len(), 2);
    assert_eq!(days[0].intervals[1].time_until, None);
}

fn absence(id: i64, status: i64) -> Value {
    json!({
        "id": id, "type": 1, "date_since": "2027-06-09", "date_until": "2027-06-10",
        "status": status, "note": null, "sick_note": null, "is_half_day": false,
        "count_hours": null
    })
}

#[tokio::test]
async fn marks_absences_the_user_may_manage() {
    let (server, client) = setup().await;
    for (scope, ids) in [
        ("viewableAbsences", vec![1, 2]),
        ("manageableAbsences", vec![2]),
    ] {
        let data: Vec<_> = ids.into_iter().map(|id| absence(id, 1)).collect();
        Mock::given(path("/v4/absences"))
            .and(query_param("scope", scope))
            .and(query_param("filter[users_id]", "7"))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({"data": data})))
            .mount(&server)
            .await;
    }
    let absences = client.absences(7).await.unwrap();
    assert_eq!(
        absences.iter().map(|a| a.manageable).collect::<Vec<_>>(),
        [false, true]
    );
}

#[tokio::test]
async fn withdraws_a_request_even_if_deleting_is_forbidden() {
    let (server, client) = setup().await;
    let url = "/v4/absences/5";
    Mock::given(method("GET"))
        .and(path(url))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({"data": absence(5, 0)})))
        .mount(&server)
        .await;
    Mock::given(method("PUT"))
        .and(path(url))
        .and(body_json(json!({"status": 4})))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({"data": absence(5, 4)})))
        .expect(1)
        .mount(&server)
        .await;
    Mock::given(method("DELETE"))
        .and(path(url))
        .respond_with(ResponseTemplate::new(403))
        .expect(1)
        .mount(&server)
        .await;
    client.remove_absence(5).await.unwrap();
}

#[tokio::test]
async fn recognizes_overlapping_absences() {
    let (server, client) = setup().await;
    Mock::given(path("/v4/absences"))
        .respond_with(ResponseTemplate::new(422).set_body_json(
            json!({"errors": [{"type": "AbsenceCollision", "message": "There are other"}]}),
        ))
        .mount(&server)
        .await;
    let result = client.create_absence(&absence_input(1, None)).await;
    assert!(matches!(result, Err(Error::AbsenceCollision)));
}

fn absence_input(kind: i64, count_hours: Option<f64>) -> AbsenceInput {
    AbsenceInput {
        kind,
        date_since: "2027-06-17".into(),
        date_until: "2027-06-18".into(),
        note: None,
        sick_note: (kind == 4).then_some(false),
        count_hours,
    }
}

/// Against the real trial account, like `live_entry_lifecycle`
#[tokio::test]
#[ignore = "needs credentials and writes to the account"]
async fn live_absence_lifecycle() {
    let client = live_client();
    let me = client.me().await.unwrap();
    client.target_hours(me.id).await.unwrap();
    client.holidays(me.id, 2027).await.unwrap();
    assert_eq!(client.day_balances(me.id, 2026).await.unwrap().len(), 365);
    client
        .work_days(me.id, "2026-12-21", "2026-12-27")
        .await
        .unwrap();
    for input in [
        absence_input(1, None),
        absence_input(3, Some(16.0)),
        absence_input(4, None),
        absence_input(9, None),
    ] {
        let created = client.create_absence(&input).await.unwrap();
        let mut changed = input.clone();
        changed.date_until = "2027-06-17".into();
        changed.sick_note = input.sick_note.map(|_| true);
        let updated = client.update_absence(created.id, &changed).await;
        let listed = client.absences(me.id).await;
        client.remove_absence(created.id).await.unwrap();
        let updated = updated.unwrap();
        assert_eq!(updated.date_until, "2027-06-17");
        assert_eq!(updated.sick_note, changed.sick_note);
        assert!(listed.unwrap().iter().any(|a| a.id == created.id));
        let left = client.absences(me.id).await.unwrap();
        assert!(left.iter().all(|a| a.id != created.id));
    }
}

fn live_client() -> Client {
    let credentials = Credentials {
        user: std::env::var("CLOCKODO_API_USER").unwrap(),
        key: std::env::var("CLOCKODO_API_KEY").unwrap(),
    };
    Client::new(DEFAULT_URL, credentials).unwrap()
}

/// Against the real trial account: `docker compose run --rm live`
#[tokio::test]
#[ignore = "needs credentials and writes to the account"]
async fn live_entry_lifecycle() {
    let client = live_client();
    let (me, customers, services) = (
        client.me().await.unwrap(),
        client.customers().await.unwrap(),
        client.services().await.unwrap(),
    );
    client.projects().await.unwrap();
    let customer = customers.iter().find(|c| c.active).unwrap();
    let service = services.iter().find(|s| s.active).unwrap();
    let created = client
        .create_entry(&NewEntry {
            customers_id: customer.id,
            projects_id: None,
            subprojects_id: None,
            services_id: service.id,
            text: "rust-o-clock live test".into(),
            time_since: "2026-12-19T03:00:00Z".into(),
            time_until: "2026-12-19T03:15:00Z".into(),
        })
        .await
        .unwrap();
    let changes = EntryChanges {
        time_until: Some("2026-12-19T03:30:00Z".into()),
        ..Default::default()
    };
    let updated = client.update_entry(created.id, &changes).await;
    let listed = client
        .entries(me.id, "2026-12-19T00:00:00Z", "2026-12-20T00:00:00Z")
        .await;
    client.delete_entry(created.id).await.unwrap();
    assert_eq!(updated.unwrap().duration, Some(1800));
    assert!(listed.unwrap().iter().any(|e| e.id == created.id));
}
