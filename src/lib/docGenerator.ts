import { Document, HeadingLevel, Packer, Paragraph, TextRun } from 'docx';
import { jsPDF } from 'jspdf';
import * as XLSX from 'xlsx';
import type { ContractRecord, DocumentTemplate, MemberRecord, RecruitmentCampaign } from '../types';

function triggerDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function hexToRgb(hex: string | undefined): [number, number, number] {
  const clean = (hex || '#2B1B6F').replace('#', '');
  if (clean.length !== 6) return [43, 27, 111];
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return [43, 27, 111];
  return [r, g, b];
}

export async function generateCampaignCallDocx(
  campaign: RecruitmentCampaign,
  template?: DocumentTemplate | null
): Promise<void> {
  const org = template?.organizationName || 'The African Youth Impact Hub (AYIH)';
  const header = template?.headerText || 'APPEL OFFICIEL À CANDIDATURES';
  const contact = template?.contactInfo || 'rh@ayih-hub.org · Dakar, Sénégal';
  const footer = template?.footerText || 'Document institutionnel officiel — AYIH MANAGEMENT';
  const colorHex = (template?.primaryColor || '#2B1B6F').replace('#', '');

  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({
            children: [new TextRun({ text: org.toUpperCase(), bold: true, size: 28, color: colorHex })],
          }),
          new Paragraph({
            children: [new TextRun({ text: header, bold: true, size: 20, color: '0F8A4B' })],
          }),
          new Paragraph({
            children: [new TextRun({ text: contact, size: 18, color: '64748B' })],
            spacing: { after: 240 },
          }),
          ...(template?.bodyTemplate
            ? [
                new Paragraph({
                  text: template.bodyTemplate,
                  spacing: { after: 220 },
                }),
              ]
            : []),
          new Paragraph({
            text: `${campaign.title} (Réf. ${campaign.reference})`,
            heading: HeadingLevel.HEADING_1,
            spacing: { after: 200 },
          }),
          new Paragraph({
            children: [
              new TextRun({
                text: `Postes / Domaines : ${campaign.positions}  |  Places : ${campaign.slotsCount}  |  Clôture : ${campaign.closeDate}`,
                bold: true,
                size: 20,
              }),
            ],
            spacing: { after: 240 },
          }),
          ...[
            ['Présentation', campaign.presentation],
            ['Objectifs', campaign.objectives],
            ['Missions principales', campaign.missions],
            ['Responsabilités', campaign.responsibilities],
            ['Profil recherché & Qualifications', `${campaign.profileRequired}\n${campaign.qualifications}`],
            ['Compétences requises', campaign.skills],
            ["Conditions d'éligibilité", campaign.eligibility],
            ['Pièces à fournir', campaign.requiredDocuments.join(' · ')],
          ].flatMap(([label, val]) => [
            new Paragraph({
              text: label,
              heading: HeadingLevel.HEADING_2,
              spacing: { before: 180, after: 80 },
            }),
            new Paragraph({ text: val || 'Non précisé', spacing: { after: 120 } }),
          ]),
          new Paragraph({
            children: [new TextRun({ text: footer, italics: true, size: 18, color: '64748B' })],
            spacing: { before: 360 },
          }),
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  triggerDownload(blob, `${campaign.reference}_Appel_Candidatures.docx`);
}

export function buildCampaignCallPdfBytes(
  campaign: RecruitmentCampaign,
  template?: DocumentTemplate | null
): Uint8Array {
  const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
  const org = template?.organizationName || 'The African Youth Impact Hub (AYIH)';
  const header = template?.headerText || 'APPEL OFFICIEL À CANDIDATURES';
  const contact = template?.contactInfo || 'rh@ayih-hub.org | Dakar, Sénégal';
  const [r, g, b] = hexToRgb(template?.primaryColor);

  pdf.setFillColor(r, g, b);
  pdf.rect(0, 0, 210, 30, 'F');
  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(14);
  pdf.text(org, 16, 13);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  pdf.text(header, 16, 20);
  pdf.text(contact, 16, 25);

  let y = 40;
  if (template?.bodyTemplate?.trim()) {
    pdf.setFont('helvetica', 'italic');
    pdf.setFontSize(9);
    pdf.setTextColor(71, 85, 105);
    const introLines = pdf.splitTextToSize(template.bodyTemplate, 178);
    pdf.text(introLines, 16, y);
    y += introLines.length * 4.5 + 4;
  }

  pdf.setTextColor(15, 23, 42);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(15);
  const titleLines = pdf.splitTextToSize(campaign.title, 178);
  pdf.text(titleLines, 16, y);
  y += titleLines.length * 7 + 2;

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9.5);
  pdf.setTextColor(71, 85, 105);
  pdf.text(
    `Référence : ${campaign.reference}  |  Poste : ${campaign.positions}  |  Places : ${campaign.slotsCount}  |  Ouverture : ${campaign.openDate} — Clôture : ${campaign.closeDate}`,
    16,
    y
  );
  y += 8;
  pdf.setDrawColor(226, 232, 240);
  pdf.line(16, y, 194, y);
  y += 8;

  const sections: Array<[string, string]> = [
    ['Présentation', campaign.presentation],
    ['Objectifs', campaign.objectives],
    ['Missions principales', campaign.missions],
    ['Responsabilités', campaign.responsibilities],
    ['Profil & Qualifications', `${campaign.profileRequired}\n${campaign.qualifications}`],
    ['Compétences attendues', campaign.skills],
    ["Conditions d'éligibilité", campaign.eligibility],
    ['Pièces à fournir', campaign.requiredDocuments.join(', ')],
  ];

  for (const [heading, body] of sections) {
    if (!body?.trim()) continue;
    if (y > 260) {
      pdf.addPage();
      y = 20;
    }
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10.5);
    pdf.setTextColor(r, g, b);
    pdf.text(heading, 16, y);
    y += 5;

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9.5);
    pdf.setTextColor(30, 41, 59);
    const lines = pdf.splitTextToSize(body, 178);
    pdf.text(lines, 16, y);
    y += lines.length * 4.8 + 5;
  }

  pdf.setFontSize(8);
  pdf.setTextColor(100, 116, 139);
  pdf.text(
    template?.footerText || 'The African Youth Impact Hub (AYIH) — Document officiel généré via AYIH MANAGEMENT',
    16,
    287
  );

  return new Uint8Array(pdf.output('arraybuffer'));
}

export async function generateSampleContractTemplateDocx(): Promise<void> {
  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({
            children: [
              new TextRun({
                text: 'THE AFRICAN YOUTH IMPACT HUB (AYIH)',
                bold: true,
                size: 28,
                color: '2B1B6F',
              }),
            ],
          }),
          new Paragraph({
            children: [
              new TextRun({
                text: 'MODÈLE TYPE — {{type_engagement}} · Réf. {{reference_contrat}}',
                bold: true,
                size: 22,
                color: '0F8A4B',
              }),
            ],
            spacing: { after: 240 },
          }),
          new Paragraph({
            text: 'Entre :',
            heading: HeadingLevel.HEADING_2,
            spacing: { after: 100 },
          }),
          new Paragraph({
            text: 'L’organisation {{organisation}}, représentée par {{manager}}, ci-après dénommée « L’Organisation »,',
            spacing: { after: 140 },
          }),
          new Paragraph({
            text: 'Et :',
            heading: HeadingLevel.HEADING_2,
            spacing: { after: 100 },
          }),
          new Paragraph({
            text: 'M./Mme {{nom_complet}} (Matricule : {{matricule}}), résidant à {{adresse}}, joignable au {{telephone}} / {{email}}, ci-après dénommé(e) « Le/La Collaborateur(trice) ».',
            spacing: { after: 220 },
          }),
          new Paragraph({
            text: 'Article 1 — Objet et Fonctions',
            heading: HeadingLevel.HEADING_2,
            spacing: { after: 80 },
          }),
          new Paragraph({
            text: 'Le/La Collaborateur(trice) est engagé(e) en qualité de {{fonction}} au sein du département {{departement}} dans le cadre d’un {{type_engagement}} ({{titre_contrat}}).',
            spacing: { after: 160 },
          }),
          new Paragraph({
            text: 'Article 2 — Durée et Prise d’effet',
            heading: HeadingLevel.HEADING_2,
            spacing: { after: 80 },
          }),
          new Paragraph({
            text: 'Le présent engagement prend effet le {{date_debut}} et s’achève le {{date_fin}}.',
            spacing: { after: 160 },
          }),
          new Paragraph({
            text: 'Article 3 — Conditions & Dispositions particulières',
            heading: HeadingLevel.HEADING_2,
            spacing: { after: 80 },
          }),
          new Paragraph({
            text: '{{notes}}',
            spacing: { after: 300 },
          }),
          new Paragraph({
            text: 'Fait le {{date_jour}}, en deux exemplaires originaux.',
            spacing: { after: 220 },
          }),
          new Paragraph({
            text: 'Pour AYIH ({{manager}})                              Le/La Collaborateur(trice) ({{nom_complet}})',
          }),
        ],
      },
    ],
  });
  const blob = await Packer.toBlob(doc);
  triggerDownload(blob, 'AYIH_Modele_Contrat_Variables.docx');
}

export async function generateContractDocx(
  contract: ContractRecord,
  member: MemberRecord | undefined
): Promise<void> {
  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({
            children: [
              new TextRun({
                text: 'THE AFRICAN YOUTH IMPACT HUB (AYIH)',
                bold: true,
                size: 26,
                color: '2B1B6F',
              }),
            ],
          }),
          new Paragraph({
            text: `${contract.contractType.toUpperCase()} — Réf. ${contract.reference}`,
            heading: HeadingLevel.HEADING_1,
            spacing: { before: 160, after: 200 },
          }),
          new Paragraph({ text: `Intitulé : ${contract.title}`, spacing: { after: 120 } }),
          new Paragraph({
            text: `Collaborateur : ${member?.fullName || 'Non renseigné'} (${member?.memberCode || '—'})`,
            spacing: { after: 100 },
          }),
          new Paragraph({
            text: `Fonction : ${member?.jobTitle || '—'}  |  Engagement : ${member?.engagementType || '—'}`,
            spacing: { after: 100 },
          }),
          new Paragraph({
            text: `Date de prise d’effet : ${contract.startDate}  |  Échéance : ${contract.endDate || 'Durée indéterminée'}`,
            spacing: { after: 200 },
          }),
          new Paragraph({
            text:
              contract.generatedText ||
              contract.notes ||
              'Les parties s’engagent à respecter les statuts, le règlement intérieur et la charte éthique de AYIH.',
            spacing: { after: 360 },
          }),
          new Paragraph({
            text: 'Pour The African Youth Impact Hub (AYIH)                    Le/La Collaborateur(trice)',
          }),
        ],
      },
    ],
  });
  const blob = await Packer.toBlob(doc);
  triggerDownload(blob, `${contract.reference}.docx`);
}

export function buildContractPdfBytes(
  contract: ContractRecord,
  member: MemberRecord | undefined
): Uint8Array {
  const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
  pdf.setFillColor(43, 27, 111);
  pdf.rect(0, 0, 210, 26, 'F');
  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(13);
  pdf.text('THE AFRICAN YOUTH IMPACT HUB (AYIH)', 16, 12);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  pdf.text(`ACTE D'ENGAGEMENT · ${contract.contractType.toUpperCase()}`, 16, 19);

  let y = 38;
  pdf.setTextColor(15, 23, 42);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(14);
  pdf.text(contract.title, 16, y);
  y += 8;
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(10);
  pdf.text(`Référence : ${contract.reference}`, 16, y);
  y += 6.5;
  pdf.text(`Collaborateur : ${member?.fullName || '—'} (${member?.memberCode || '—'})`, 16, y);
  y += 6.5;
  pdf.text(`Fonction : ${member?.jobTitle || '—'}`, 16, y);
  y += 6.5;
  pdf.text(
    `Date d'effet : ${contract.startDate}   |   Date de fin : ${contract.endDate || 'Durée indéterminée'}`,
    16,
    y
  );
  y += 6.5;
  pdf.text(`Statut de signature : ${contract.signatureStatus}`, 16, y);
  y += 10;

  pdf.setDrawColor(226, 232, 240);
  pdf.line(16, y, 194, y);
  y += 9;

  const bodyText =
    contract.generatedText?.trim() ||
    contract.notes ||
    "Le présent acte formalise l'engagement du collaborateur au sein de The African Youth Impact Hub (AYIH) dans le respect des procédures internes, de confidentialité et d'éthique institutionnelle.";

  const paragraphs = bodyText.split('\n');
  for (const para of paragraphs) {
    if (!para.trim()) {
      y += 4;
      continue;
    }
    const lines = pdf.splitTextToSize(para, 178);
    for (const line of lines) {
      if (y > 268) {
        pdf.addPage();
        y = 20;
      }
      pdf.text(line, 16, y);
      y += 5.2;
    }
    y += 2;
  }

  if (y > 250) {
    pdf.addPage();
    y = 24;
  } else {
    y += 12;
  }
  pdf.setFont('helvetica', 'bold');
  pdf.text('Signature Direction AYIH', 20, y);
  pdf.text('Signature Collaborateur', 130, y);
  return new Uint8Array(pdf.output('arraybuffer'));
}

export function buildTabularReportPdfBytes(
  title: string,
  subtitle: string,
  headers: string[],
  rows: Array<Array<string | number>>
): Uint8Array {
  const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
  pdf.setFillColor(43, 27, 111);
  pdf.rect(0, 0, 210, 24, 'F');
  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(12);
  pdf.text('AYIH MANAGEMENT — RAPPORT INSTITUTIONNEL', 16, 11);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  pdf.text(subtitle, 16, 18);

  let y = 36;
  pdf.setTextColor(15, 23, 42);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(13);
  pdf.text(title, 16, y);
  y += 10;

  pdf.setFontSize(8.5);
  const colW = Math.floor(178 / Math.max(1, headers.length));
  pdf.setFillColor(241, 245, 249);
  pdf.rect(16, y - 4, 178, 7, 'F');
  headers.forEach((h, idx) => {
    pdf.text(String(h).slice(0, 24), 18 + idx * colW, y);
  });
  y += 7;

  pdf.setFont('helvetica', 'normal');
  for (const row of rows) {
    if (y > 275) {
      pdf.addPage();
      y = 20;
    }
    row.forEach((cell, idx) => {
      pdf.text(String(cell ?? '—').slice(0, 24), 18 + idx * colW, y);
    });
    y += 6;
  }

  return new Uint8Array(pdf.output('arraybuffer'));
}

export function exportRowsToExcel(
  sheetName: string,
  fileName: string,
  rows: Array<Record<string, unknown>>
): void {
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 30));
  XLSX.writeFile(wb, fileName);
}

export async function parseSpreadsheetFile(
  file: File
): Promise<{ columns: string[]; rows: Array<Record<string, string>> }> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  const firstSheet = wb.Sheets[wb.SheetNames[0]];
  const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, { defval: '' });
  const normalizedRows = json.map((r) => {
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(r)) {
      out[String(k).trim()] = String(v ?? '').trim();
    }
    return out;
  });
  const columns = normalizedRows.length > 0 ? Object.keys(normalizedRows[0]) : [];
  return { columns, rows: normalizedRows };
}
