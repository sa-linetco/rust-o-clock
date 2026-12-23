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
    /// Color number 1 to 9 from the Clockodo palette.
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

/// Time or lump sum entry. Fields that only exist for one kind are optional.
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

/// Clockodo decides whether the entry is billable, based on customer and project.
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

/// Partial update: Clockodo leaves fields that are not set unchanged.
/// `Some(None)` explicitly clears a field.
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
    /// Can the signed-in user change it even after approval?
    #[serde(default)]
    pub manageable: bool,
}

/// Clockodo sets the status: requested or approved right away, depending on the user's rights.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AbsenceInput {
    #[serde(rename = "type")]
    pub kind: i64,
    pub date_since: String,
    pub date_until: String,
    pub note: Option<String>,
    /// Sick days only
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sick_note: Option<bool>,
    /// Overtime reduction only, and required there: hours in the whole period
    #[serde(skip_serializing_if = "Option::is_none")]
    pub count_hours: Option<f64>,
}

/// Target hours per weekday. With monthly targets, the daily values are missing.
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

/// One day of Clockodo's user report. The specification only gives the types of these fields.
/// Observed on a trial account, all in seconds:
/// - `diff` is the day's contribution to the overtime balance. It already credits absences,
///   e.g. a vacation day keeps its target and counts the same amount as worked, so `diff` is 0.
///   Days after today have no `diff`.
/// - `hours` is the credited time: the work time minus automatic breaks, plus the credit for
///   absences. Without any of these it is missing.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct DayBalance {
    pub date: String,
    pub diff: Option<f64>,
    pub hours: Option<f64>,
    /// An absence or overtime reduction is credited on this day, so `hours` is more than work.
    pub absent: bool,
}

/// Work time of a day in Clockodo, from `/v2/workTimes`. Usually the time of the entries, but
/// entries booked after the work time edit lock of the user do not count as work time.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct WorkDay {
    pub date: String,
    /// Extra work time in seconds, only on days before 2023
    #[serde(default)]
    pub offset: i64,
    pub intervals: Vec<WorkInterval>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct WorkInterval {
    pub time_since: String,
    /// Missing while a clock is running
    pub time_until: Option<String>,
}
