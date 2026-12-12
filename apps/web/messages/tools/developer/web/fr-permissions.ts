export const permissions = {
  Permissions: "Autorisations",
  Owner: "Propriétaire",
  Group: "Groupe",
  Others: "Autres",
  Read: "Lecture",
  Write: "Écriture",
  Execute: "Exécution",
  "Special bits": "Bits spéciaux",
  Setuid: "Setuid",
  Setgid: "Setgid",
  Sticky: "Sticky",
  Octal: "Octal",
  Symbolic: "Symbolique",
  "Not a valid mode.": "Mode non valide.",
  Command: "Commande",
  "File or folder": "Fichier ou dossier",
  "Apply to folder contents (-R)": "Appliquer au contenu du dossier (-R)",
  "Octal command": "Commande octale",
  "Symbolic command": "Commande symbolique",
  "Owner reads and writes; everyone else reads. Typical for files.":
    "Le propriétaire lit et écrit ; les autres lisent. Courant pour les fichiers.",
  "Owner has full access; everyone else reads and runs. Typical for programs and folders.":
    "Le propriétaire a un accès complet ; les autres lisent et exécutent. Courant pour les programmes et dossiers.",
  "Only the owner reads and writes. For private files.":
    "Seul le propriétaire lit et écrit. Pour les fichiers privés.",
  "Only the owner has access. For private folders and scripts.":
    "Seul le propriétaire a accès. Pour les dossiers et scripts privés.",
  "Only the owner can read. For keys and secrets.":
    "Seul le propriétaire peut lire. Pour les clés et secrets.",
  "Owner and group read and write; others read. For shared project files.":
    "Le propriétaire et le groupe lisent et écrivent ; les autres lisent. Pour les fichiers de projet partagés.",
  "Everyone can read, write, and run. Avoid this.":
    "Tout le monde peut lire, écrire et exécuter. À éviter.",
  "Anyone on the system can change this file.":
    "N'importe qui sur le système peut modifier ce fichier.",
  Umask: "Umask",
  "New files": "Nouveaux fichiers",
  "New folders": "Nouveaux dossiers",
  "The umask removes permissions from the defaults: 666 for files and 777 for folders.":
    "L'umask retire des autorisations aux valeurs par défaut : 666 pour les fichiers et 777 pour les dossiers.",
  "Setuid runs a program as its owner, setgid as its group, and the sticky bit lets only owners delete files in a shared folder.":
    "Setuid exécute un programme en tant que son propriétaire, setgid en tant que son groupe, et le sticky bit ne permet qu'aux propriétaires de supprimer des fichiers dans un dossier partagé.",
} as const;
