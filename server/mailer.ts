export interface VerificationEmailResult {
  deliveredByEmail: boolean;
  provider: 'apps_script_gmail' | 'preview_fallback';
  devCode?: string;
}

export async function sendCandidateVerificationEmail(params: {
  toEmail: string;
  fullName: string;
  code: string;
  campaignTitle?: string;
}): Promise<VerificationEmailResult> {
  const webhookUrl = process.env.GMAIL_APPS_SCRIPT_URL?.trim();

  const subject = `AYIH Recrutement — Code de vérification : ${params.code}`;
  const text = `Bonjour ${params.fullName},\n\nVoici votre code de vérification pour activer votre Espace Candidat AYIH${
    params.campaignTitle ? ` (${params.campaignTitle})` : ''
  } : ${params.code}\n\nCe code est valable 15 minutes.\n\nCordialement,\nThe African Youth Impact Hub (AYIH)`;

  const html = `
    <div style="font-family: Arial, sans-serif; color: #0F172A; max-width: 520px; margin: 0 auto; border: 1px solid #E2E8F0; border-radius: 8px; padding: 24px;">
      <h2 style="color: #2B1B6F; margin-top: 0;">The African Youth Impact Hub (AYIH)</h2>
      <p>Bonjour <strong>${params.fullName}</strong>,</p>
      <p>Voici votre code de vérification pour activer votre Espace Candidat :</p>
      <div style="font-size: 28px; font-weight: bold; letter-spacing: 6px; color: #2B1B6F; background: #F8F9FC; padding: 14px 20px; border-radius: 6px; text-align: center; margin: 18px 0;">
        ${params.code}
      </div>
      <p style="font-size: 13px; color: #64748B;">Ce code est valable pendant 15 minutes. Si vous n'êtes pas à l'origine de cette demande, ignorez ce message.</p>
    </div>
  `;

  if (webhookUrl && webhookUrl.startsWith('https://')) {
    const resp = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        to: params.toEmail,
        subject,
        text,
        html,
        secret: process.env.GMAIL_APPS_SCRIPT_SECRET || '',
      }),
    });

    if (!resp.ok) {
      throw new Error("Échec de l'envoi de l'e-mail de vérification via Google Apps Script.");
    }
    return { deliveredByEmail: true, provider: 'apps_script_gmail' };
  }

  return {
    deliveredByEmail: false,
    provider: 'preview_fallback',
    devCode: params.code,
  };
}
