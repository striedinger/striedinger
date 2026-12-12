export const permissions = {
  Permissions: "Berechtigungen",
  Owner: "Eigentümer",
  Group: "Gruppe",
  Others: "Andere",
  Read: "Lesen",
  Write: "Schreiben",
  Execute: "Ausführen",
  "Special bits": "Spezialbits",
  Setuid: "Setuid",
  Setgid: "Setgid",
  Sticky: "Sticky",
  Octal: "Oktal",
  Symbolic: "Symbolisch",
  "Not a valid mode.": "Kein gültiger Modus.",
  Command: "Befehl",
  "File or folder": "Datei oder Ordner",
  "Apply to folder contents (-R)": "Auf Ordnerinhalt anwenden (-R)",
  "Octal command": "Oktaler Befehl",
  "Symbolic command": "Symbolischer Befehl",
  "Owner reads and writes; everyone else reads. Typical for files.":
    "Eigentümer liest und schreibt, alle anderen lesen. Typisch für Dateien.",
  "Owner has full access; everyone else reads and runs. Typical for programs and folders.":
    "Eigentümer hat vollen Zugriff, alle anderen lesen und führen aus. Typisch für Programme und Ordner.",
  "Only the owner reads and writes. For private files.":
    "Nur der Eigentümer liest und schreibt. Für private Dateien.",
  "Only the owner has access. For private folders and scripts.":
    "Nur der Eigentümer hat Zugriff. Für private Ordner und Skripte.",
  "Only the owner can read. For keys and secrets.":
    "Nur der Eigentümer darf lesen. Für Schlüssel und Geheimnisse.",
  "Owner and group read and write; others read. For shared project files.":
    "Eigentümer und Gruppe lesen und schreiben, andere lesen. Für gemeinsame Projektdateien.",
  "Everyone can read, write, and run. Avoid this.":
    "Alle dürfen lesen, schreiben und ausführen. Vermeiden.",
  "Anyone on the system can change this file.": "Jeder im System kann diese Datei ändern.",
  Umask: "Umask",
  "New files": "Neue Dateien",
  "New folders": "Neue Ordner",
  "The umask removes permissions from the defaults: 666 for files and 777 for folders.":
    "Die Umask entfernt Berechtigungen von den Standardwerten: 666 für Dateien und 777 für Ordner.",
  "Setuid runs a program as its owner, setgid as its group, and the sticky bit lets only owners delete files in a shared folder.":
    "Setuid führt ein Programm als dessen Eigentümer aus, Setgid als dessen Gruppe, und das Sticky-Bit lässt in einem gemeinsamen Ordner nur Eigentümer Dateien löschen.",
} as const;
