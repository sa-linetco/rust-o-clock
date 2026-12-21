export const de = {
  loading: "Lädt …",
  close: "Schließen",
  // Anmeldung
  loginTitle: "Mit Clockodo verbinden",
  loginHint: "Den API-Schlüssel findest du in Clockodo unter „Persönliche Daten“.",
  email: "E-Mail-Adresse",
  apiKey: "API-Schlüssel",
  connect: "Verbinden",
  connecting: "Verbindung wird geprüft …",
  retry: "Erneut versuchen",
  // Übersicht
  day: "Tag",
  week: "Woche",
  today: "Heute",
  previousDay: "Vorheriger Tag",
  nextDay: "Nächster Tag",
  previousWeek: "Vorherige Woche",
  nextWeek: "Nächste Woche",
  refresh: "Aktualisieren",
  weekTotal: "Woche gesamt",
  noEntries: "Noch keine Einträge an diesem Tag.",
  running: "läuft",
  lumpsum: "Pauschale",
  notBillable: "nicht abrechenbar",
  billed: "abgerechnet",
  noText: "Ohne Beschreibung",
  // Fehler
  errorUnauthorized: "Clockodo hat die Zugangsdaten abgelehnt.",
  errorNetwork: "Clockodo ist nicht erreichbar. Prüfe die Internetverbindung.",
  errorKeyring: "Der System-Schlüsselbund ist nicht verfügbar. Die Anmeldung gilt nur bis zum Beenden.",
};

export type Messages = typeof de;
