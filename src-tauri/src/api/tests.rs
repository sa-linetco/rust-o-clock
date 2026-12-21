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
            ResponseTemplate::new(400).set_body_json(json!({"error": {"message": "Gesperrt"}})),
        )
        .mount(&server)
        .await;
    assert!(matches!(client.me().await, Err(Error::Unauthorized)));
    assert_eq!(
        client.delete_entry(1).await.unwrap_err().to_string(),
        "Gesperrt"
    );
    let offline = Client::new("http://127.0.0.1:1", client.credentials.clone()).unwrap();
    assert!(matches!(offline.me().await, Err(Error::Network(_))));
}

/// Gegen das echte Testkonto: `docker compose run --rm live`
#[tokio::test]
#[ignore = "braucht Zugangsdaten und schreibt in das Konto"]
async fn live_entry_lifecycle() {
    let credentials = Credentials {
        user: std::env::var("CLOCKODO_API_USER").unwrap(),
        key: std::env::var("CLOCKODO_API_KEY").unwrap(),
    };
    let client = Client::new(DEFAULT_URL, credentials).unwrap();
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
            billable: 0,
            text: "rust-o-clock Live-Test".into(),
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
