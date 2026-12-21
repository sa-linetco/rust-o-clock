use serde::{Deserialize, Deserializer, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct User {
    pub id: i64,
    pub name: String,
    #[serde(default = "yes")]
    pub weekstart_monday: bool,
}

fn yes() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Customer {
    pub id: i64,
    pub name: String,
    /// Farbnummer 1–9 aus der Clockodo-Palette.
    pub color: i64,
    pub active: bool,
    pub billable_default: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Project {
    pub id: i64,
    pub customers_id: i64,
    pub name: String,
    pub active: bool,
    pub completed: bool,
    pub billable_default: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Service {
    pub id: i64,
    pub name: String,
    pub active: bool,
}

/// Zeit- oder Pauschaleintrag. Felder, die nur bei einer Art vorkommen, sind optional.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Entry {
    pub id: i64,
    #[serde(rename = "type")]
    pub kind: i64,
    pub customers_id: i64,
    pub projects_id: Option<i64>,
    pub subprojects_id: Option<i64>,
    pub services_id: Option<i64>,
    pub billable: i64,
    pub text: Option<String>,
    pub time_since: String,
    pub time_until: Option<String>,
    pub duration: Option<i64>,
    pub customers_name: Option<String>,
    pub projects_name: Option<String>,
    pub services_name: Option<String>,
}

/// Ob der Eintrag abrechenbar ist, entscheidet Clockodo nach Kunde und Projekt.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NewEntry {
    pub customers_id: i64,
    pub projects_id: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub subprojects_id: Option<i64>,
    pub services_id: i64,
    pub text: String,
    pub time_since: String,
    pub time_until: String,
}

/// Teilaktualisierung: Nicht gesetzte Felder lässt Clockodo unverändert.
/// `Some(None)` leert ein Feld ausdrücklich.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct EntryChanges {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub customers_id: Option<i64>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    pub projects_id: Option<Option<i64>>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    pub subprojects_id: Option<Option<i64>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub services_id: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub billable: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub text: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub time_since: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub time_until: Option<String>,
}

fn present<'de, D: Deserializer<'de>>(d: D) -> Result<Option<Option<i64>>, D::Error> {
    Option::<i64>::deserialize(d).map(Some)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Absence {
    pub id: i64,
    #[serde(rename = "type")]
    pub kind: i64,
    pub date_since: String,
    pub date_until: String,
    pub status: i64,
    pub note: Option<String>,
    pub sick_note: Option<bool>,
    pub is_half_day: bool,
    pub count_hours: Option<f64>,
    /// Darf der angemeldete Benutzer sie auch nach der Genehmigung ändern?
    #[serde(default)]
    pub manageable: bool,
}

/// Den Status setzt Clockodo: je nach Rechten beantragt oder gleich genehmigt.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AbsenceInput {
    #[serde(rename = "type")]
    pub kind: i64,
    pub date_since: String,
    pub date_until: String,
    pub note: Option<String>,
    /// Nur bei Krankheit
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sick_note: Option<bool>,
    /// Nur bei Überstundenabbau, dort Pflicht: Stunden im ganzen Zeitraum
    #[serde(skip_serializing_if = "Option::is_none")]
    pub count_hours: Option<f64>,
}

/// Sollstunden je Wochentag. Bei monatlichem Soll fehlen die Tageswerte.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TargetHours {
    pub date_since: String,
    pub date_until: Option<String>,
    pub monday: Option<f64>,
    pub tuesday: Option<f64>,
    pub wednesday: Option<f64>,
    pub thursday: Option<f64>,
    pub friday: Option<f64>,
    pub saturday: Option<f64>,
    pub sunday: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Holiday {
    pub evaluated_date: String,
    pub name: String,
    pub half_day: bool,
}
