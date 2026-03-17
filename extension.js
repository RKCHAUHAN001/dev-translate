// @ts-nocheck
const vscode = require('vscode');
const { translate } = require('@vitalets/google-translate-api');

// Expanded Language List
const languages = [
    { label: "English", code: "en" },
    { label: "Hindi", code: "hi" },
    { label: "Spanish", code: "es" },
    { label: "French", code: "fr" },
    { label: "German", code: "de" },
    { label: "Chinese (Simplified)", code: "zh-cn" },
    { label: "Chinese (Traditional)", code: "zh-tw" },
    { label: "Japanese", code: "ja" },
    { label: "Korean", code: "ko" },
    { label: "Russian", code: "ru" },
    { label: "Arabic", code: "ar" },
    { label: "Portuguese", code: "pt" },
    { label: "Italian", code: "it" },
    { label: "Turkish", code: "tr" },
    { label: "Dutch", code: "nl" },
    { label: "Polish", code: "pl" },
    { label: "Vietnamese", code: "vi" },
    { label: "Thai", code: "th" },
    { label: "Indonesian", code: "id" },
    { label: "Bengali", code: "bn" }
];

let currentLanguage = languages[0]; // Default to English
let myStatusBarItem;

function activate(context) {
    // 1. Initialize Status Bar Item
    myStatusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
    myStatusBarItem.command = 'devtranslator.selectLanguage';
    context.subscriptions.push(myStatusBarItem);

    // Load initial language from settings or default
    const config = vscode.workspace.getConfiguration('devTranslator');
    const savedCode = config.get('defaultLanguage') || 'en';
    const initialLang = languages.find(l => l.code === savedCode) || languages[0];
    updateLanguage(initialLang);
    myStatusBarItem.show();

    // =============================
    // COMMAND: SELECT LANGUAGE
    // =============================
    const selectLanguageCommand = vscode.commands.registerCommand('devtranslator.selectLanguage', async () => {
        const selection = await vscode.window.showQuickPick(languages, {
            placeHolder: "Select Target Language for Dev Translator"
        });

        if (selection) {
            updateLanguage(selection);
            vscode.window.showInformationMessage(`Target language set to: ${selection.label}`);
        }
    });

    // =============================
    // COMMAND: TRANSLATE SELECTION
    // =============================
    const translateCommand = vscode.commands.registerCommand('devtranslator.translate', async function runTranslate() {
        const editor = vscode.window.activeTextEditor;
        if (!editor) return;

        const selection = editor.selection;
        const text = editor.document.getText(selection).trim();

        if (!text) {
            vscode.window.showInformationMessage("Please select text first.");
            return;
        }

        try {
            const result = await translate(text, { from: 'auto', to: currentLanguage.code });
            
            const action = await vscode.window.showInformationMessage(
                `(${currentLanguage.label}): ${result.text}`,
                "Replace Text",
                "Copy",
                "Change Language"
            );

            if (action === "Replace Text") {
                editor.edit(editBuilder => editBuilder.replace(selection, result.text));
            } else if (action === "Copy") {
                vscode.env.clipboard.writeText(result.text);
            } else if (action === "Change Language") {
                // Trigger language picker and then re-run this command
                await vscode.commands.executeCommand('devtranslator.selectLanguage');
                vscode.commands.executeCommand('devtranslator.translate');
            }

        } catch (err) {
            vscode.window.showErrorMessage("Translation failed. Check your connection.");
        }
    });

    // =============================
    // COMMAND: REWRITE FOR DEVS
    // =============================
    const rewriteCommand = vscode.commands.registerCommand('devtranslator.rewrite', async () => {
        const editor = vscode.window.activeTextEditor;
        if (!editor) return;

        const selection = editor.selection;
        const text = editor.document.getText(selection).trim();
        if (!text) return;

        try {
            // Rewrite always targets English for code comments
            const result = await translate(text, { from: 'auto', to: 'en' });
            const rewritten = "// " + result.text.charAt(0).toUpperCase() + result.text.slice(1).replace(/\.$/, "");

            const action = await vscode.window.showInformationMessage(`Dev Comment: ${rewritten}`, "Replace", "Copy");
            if (action === "Replace") {
                editor.edit(editBuilder => editBuilder.replace(selection, rewritten));
            } else if (action === "Copy") {
                vscode.env.clipboard.writeText(rewritten);
            }
        } catch (err) {
            vscode.window.showErrorMessage("Rewrite failed.");
        }
    });

    // =============================
    // COMMAND: TRANSLATE FILE COMMENTS
    // =============================
    const translateCommentsCommand = vscode.commands.registerCommand('devtranslator.translateComments', async () => {
        const editor = vscode.window.activeTextEditor;
        if (!editor) return;

        const document = editor.document;
        const fullText = document.getText();

        // Safety Regex: matches //, #, and /* */ but avoids URLs (no colon before //)
        const commentRegex = /((?<!:)\/\/.*$|(?<!:)#.*$|\/\*[\s\S]*?\*\/)/gm;
        
        let matches = [];
        let match;
        while ((match = commentRegex.exec(fullText)) !== null) {
            matches.push({ text: match[0], index: match.index, length: match[0].length });
        }

        if (matches.length === 0) {
            vscode.window.showInformationMessage("No comments found in this file.");
            return;
        }

        vscode.window.withProgress({
            location: vscode.ProgressLocation.Notification,
            title: `Translating ${matches.length} comments to ${currentLanguage.label}...`,
            cancellable: false
        }, async (progress) => {
            const edits = [];
            const promises = matches.map(async (m, i) => {
                try {
                    const res = await translate(m.text, { from: 'auto', to: currentLanguage.code });
                    const startPos = document.positionAt(m.index);
                    const endPos = document.positionAt(m.index + m.length);
                    edits.push({ range: new vscode.Range(startPos, endPos), newText: res.text });
                    progress.report({ increment: (1 / matches.length) * 100 });
                } catch (e) { }
            });

            await Promise.all(promises);

            if (edits.length > 0) {
                await editor.edit(editBuilder => {
                    edits.forEach(e => editBuilder.replace(e.range, e.newText));
                });
                vscode.window.showInformationMessage(`Successfully translated ${edits.length} comments.`);
            }
        });
    });

    context.subscriptions.push(selectLanguageCommand, translateCommand, rewriteCommand, translateCommentsCommand);
}

// Helper to update global state and UI
function updateLanguage(langObj) {
    currentLanguage = langObj;
    myStatusBarItem.text = `$(globe) Translate: ${currentLanguage.code.toUpperCase()}`;
    myStatusBarItem.tooltip = `Target Language: ${currentLanguage.label}. Click to change.`;
}

function deactivate() {}

module.exports = { activate, deactivate };