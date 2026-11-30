# Envoi des codes de vérification candidat via Gmail & Google Apps Script

AYIH MANAGEMENT prend en charge l'envoi automatique des codes de vérification aux candidats externes via un Web App **Google Apps Script** relié à votre compte Gmail institutionnel.

## 1. Déployer le script Google Apps Script

1. Rendez-vous sur [script.google.com](https://script.google.com) avec votre compte Gmail / Google Workspace AYIH.
2. Créez un nouveau projet intitulé **AYIH Mailer**.
3. Collez le code ci-dessous :

```javascript
function doPost(e) {
  var data = JSON.parse(e.postData.contents);
  var expectedSecret = "DEFINIR_UN_SECRET_OPTIONNEL";
  if (expectedSecret && data.secret !== expectedSecret) {
    return ContentService.createTextOutput(JSON.stringify({ ok: false, error: "Unauthorized" }))
      .setMimeType(ContentService.MimeType.JSON);
  }
  MailApp.sendEmail({
    to: data.to,
    subject: data.subject,
    body: data.text,
    htmlBody: data.html,
    name: "AYIH Recrutement"
  });
  return ContentService.createTextOutput(JSON.stringify({ ok: true }))
    .setMimeType(ContentService.MimeType.JSON);
}
```

4. Cliquez sur **Déployer > Nouveau déploiement > Application Web**.
5. Exécuter en tant que : **Moi** · Qui a accès : **Tout le monde**.
6. Copiez l'URL de déploiement (`https://script.google.com/macros/s/.../exec`).

## 2. Configurer AYIH MANAGEMENT

Ajoutez dans vos variables d'environnement (`.env.local` ou AI Studio Secrets) :

```env
GMAIL_APPS_SCRIPT_URL="https://script.google.com/macros/s/VOTRE_ID/exec"
GMAIL_APPS_SCRIPT_SECRET="DEFINIR_UN_SECRET_OPTIONNEL"
```
