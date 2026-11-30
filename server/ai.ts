import { GoogleGenAI, Type } from '@google/genai';
import type {
  ApplicationAiAnalysis,
  ApplicationRecord,
  RecruitmentCampaign,
  UserAccount,
} from './types.ts';
import { getDb } from './store.ts';
import { userHasPermission } from './auth.ts';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'Clé API Gemini non configurée sur le serveur (GEMINI_API_KEY). Configurez-la dans Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export async function runCentralAssistant(params: {
  user: UserAccount;
  contextModule: string;
  prompt: string;
}): Promise<string> {
  const ai = getGeminiClient();
  const db = getDb();

  const dept = db.departments.find((d) => d.id === params.user.departmentId);
  const accessibleSummary: string[] = [
    `Utilisateur: ${params.user.fullName} (${params.user.jobTitle})`,
    `Département: ${dept?.name || 'Général'}`,
    `Module actif: ${params.contextModule}`,
  ];

  if (userHasPermission(params.user, 'hr_members', 'view')) {
    accessibleSummary.push(`Membres actifs enregistrés: ${db.members.filter((m) => m.status === 'active').length}`);
  }
  if (userHasPermission(params.user, 'hr_recruitment', 'view')) {
    accessibleSummary.push(
      `Campagnes recrutement: ${db.campaigns.length} (${db.applications.length} candidatures au total)`
    );
  }
  if (userHasPermission(params.user, 'hr_onboarding', 'view')) {
    accessibleSummary.push(`Dossiers d'intégration en cours: ${db.onboarding.length}`);
  }
  if (userHasPermission(params.user, 'hr_contracts', 'view')) {
    accessibleSummary.push(`Contrats enregistrés: ${db.contracts.length}`);
  }
  if (userHasPermission(params.user, 'hr_leaves', 'view')) {
    accessibleSummary.push(
      `Demandes de congés en attente: ${db.leaveRequests.filter((l) => l.status === 'pending').length}`
    );
  }

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Contexte autorisé de l'utilisateur:\n${accessibleSummary.join('\n')}\n\nDemande de l'utilisateur:\n${params.prompt}`,
    config: {
      systemInstruction:
        "Tu es l'Assistant Institutionnel d'AYIH MANAGEMENT (The African Youth Impact Hub). Réponds en français professionnel, clair, structuré et concis. Ne divulgue jamais de données de modules auxquels l'utilisateur n'a pas accès. Pour toute décision RH ou de recrutement, précise toujours que la validation finale demeure humaine.",
    },
  });

  return response.text || 'Aucune réponse générée.';
}

export async function analyzeApplicationWithAi(params: {
  campaign: RecruitmentCampaign;
  application: ApplicationRecord;
}): Promise<ApplicationAiAnalysis> {
  const ai = getGeminiClient();

  const criteriaList = params.campaign.criteria
    .map((c) => `- ${c.label} (pondération ${c.weight}%)`)
    .join('\n');

  const prompt = `Analyse cette candidature pour la campagne "${params.campaign.title}" (Réf: ${params.campaign.reference}).

Profil recherché: ${params.campaign.profileRequired}
Compétences attendues: ${params.campaign.skills}
Qualifications: ${params.campaign.qualifications}
Critères de présélection:
${criteriaList || '- Adéquation globale au poste (100%)'}

Dossier du candidat:
Nom: ${params.application.fullName}
Poste visé: ${params.application.positionApplied}
Formation: ${params.application.education}
Expérience: ${params.application.experience}
Compétences déclarées: ${params.application.skills.join(', ')}
Lettre / Motivation: ${params.application.motivation}
`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      systemInstruction:
        "Tu es un analyste RH institutionnel d'AYIH. Extrais les compétences clés, évalue l'alignement objectif avec les critères de la campagne et rédige une synthèse factuelle en français. L'IA assiste la présélection sans jamais décider à la place du jury humain.",
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          summary: { type: Type.STRING },
          extractedSkills: { type: Type.ARRAY, items: { type: Type.STRING } },
          motivationScore: { type: Type.NUMBER },
          criteriaFitScore: { type: Type.NUMBER },
          strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
          concerns: { type: Type.ARRAY, items: { type: Type.STRING } },
          recommendedRankNote: { type: Type.STRING },
        },
        required: [
          'summary',
          'extractedSkills',
          'motivationScore',
          'criteriaFitScore',
          'strengths',
          'concerns',
          'recommendedRankNote',
        ],
      },
    },
  });

  const parsed = JSON.parse(response.text || '{}') as Omit<ApplicationAiAnalysis, 'analyzedAt'>;
  return {
    ...parsed,
    analyzedAt: new Date().toISOString(),
  };
}

export async function generateHrSynthesis(params: {
  topic: string;
  dataSummary: string;
}): Promise<string> {
  const ai = getGeminiClient();
  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Sujet: ${params.topic}\n\nDonnées structurées:\n${params.dataSummary}`,
    config: {
      systemInstruction:
        "Rédige une synthèse institutionnelle claire et professionnelle en français pour la direction des ressources humaines d'AYIH. Mets en avant les faits chiffrés, points d'attention et recommandations actionnables.",
    },
  });
  return response.text || '';
}
