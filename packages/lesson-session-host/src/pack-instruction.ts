// packages/lesson-session-host/src/pack-instruction.ts
//
// The route A instruction a teacher pastes next to the lesson file in the course page: the text of
// tools/experience_packet.py (PACK_TEXT[...]["instruction"]). The two writers are held to the same fixture files
// (src/fixtures/pack-instruction.{en,fr}.txt) by pack-instruction.test.ts and tools/test_pack_instruction_fixture.py.

/** The address docs/start/installation.md gives for the extension (MARKETPLACE_URL in experience_packet.py). */
export const MARKETPLACE_URL = "https://marketplace.visualstudio.com/items?itemName=holobiomicslab.studium-vscode";

export function packInstruction(a: {
  title: string; reviewer: string; date: string; fingerprint: string; file: string; language: "en" | "fr";
  draftedWithAi?: boolean;
}): string {
  if (a.language === "fr") {
    return "Leçon : " + a.title + "\n"
      + "Validée par " + a.reviewer + " le " + a.date + ". Empreinte de la leçon : " + a.fingerprint + ".\n"
      + (a.draftedWithAi ? "Rédigée avec un assistant d'IA.\n" : "")
      + "\n"
      + "1. Installez VS Code, puis l'extension Studium (" + MARKETPLACE_URL + ").\n"
      + "2. Téléchargez " + a.file + " depuis cette page de cours.\n"
      + "3. Dans VS Code, ouvrez la vue Studium, choisissez « Importer un fichier de leçon » "
      + "et sélectionnez le fichier téléchargé.\n"
      + "\n"
      + "Dans le volet Studium, la leçon se joue sur votre ordinateur et vos réponses y restent. "
      + "Si vous y associez un assistant d'IA, le fournisseur de cet assistant reçoit ce que l'assistant lit.";
  }
  return "Lesson: " + a.title + "\n"
    + "Validated by " + a.reviewer + " on " + a.date + ". Lesson fingerprint: " + a.fingerprint + ".\n"
    + (a.draftedWithAi ? "Drafted with an AI assistant.\n" : "")
    + "\n"
    + "1. Install VS Code, then the Studium extension (" + MARKETPLACE_URL + ").\n"
    + "2. Download " + a.file + " from this course page.\n"
    + '3. In VS Code, open the Studium view, choose "Import a lesson file" and select the downloaded file.\n'
    + "\n"
    + "In the Studium pane the lesson plays on your computer and your answers stay there. "
    + "If you use an AI assistant with it, that assistant's provider receives what the assistant reads.";
}
