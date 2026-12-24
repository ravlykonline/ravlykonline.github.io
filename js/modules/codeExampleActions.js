import { buildShareLink, copyTextToClipboard } from './share.js';

export function getExampleCodeText(rawCode) {
    return String(rawCode || '')
        .replace(/\r\n/g, '\n')
        .replace(/\n+$/u, '');
}

export function buildExampleEditorLink(code, editorHref = 'index.html', currentUrl = 'https://ravlyk.org/manual.html') {
    const editorUrl = new URL(editorHref, currentUrl).toString();
    return buildShareLink(getExampleCodeText(code), editorUrl);
}

function setCopyButtonContent(documentRef, button, iconClass, text) {
    const icon = documentRef.createElement('span');
    icon.className = `ui-icon ${iconClass}`;
    icon.setAttribute('aria-hidden', 'true');
    const label = documentRef.createElement('span');
    label.className = 'manual-code-copy-label';
    label.textContent = text;
    button.replaceChildren(icon, label);
}

/** Додає кнопки «Скопіювати» та «Відкрити в редакторі» до кожного прикладу коду. */
export function initCodeExampleActions({ documentRef, windowRef, selector, editorHref = 'index.html' }) {
    const codeBlocks = Array.from(documentRef.querySelectorAll(selector));

    codeBlocks.forEach((codeBlock, index) => {
        if (codeBlock.parentElement?.classList.contains('manual-code-block')) return;

        const wrapper = documentRef.createElement('div');
        wrapper.className = 'manual-code-block';

        const toolbar = documentRef.createElement('div');
        toolbar.className = 'manual-code-toolbar';

        if (codeBlock.getAttribute?.('data-example-kind') === 'invalid') {
            const label = documentRef.createElement('span');
            label.className = 'manual-code-label';
            label.textContent = 'Приклад з помилкою';
            toolbar.append(label);
        }

        const copyButton = documentRef.createElement('button');
        copyButton.type = 'button';
        copyButton.className = 'manual-code-action manual-code-copy';
        copyButton.setAttribute('aria-label', 'Скопіювати код');
        copyButton.title = 'Скопіювати код';
        setCopyButtonContent(documentRef, copyButton, 'icon-copy', 'Скопіювати');

        const openLink = documentRef.createElement('a');
        openLink.className = 'manual-code-action manual-code-editor';
        openLink.target = '_blank';
        openLink.rel = 'noopener noreferrer';
        openLink.textContent = 'Відкрити в редакторі';

        const status = documentRef.createElement('span');
        status.className = 'visually-hidden';
        status.setAttribute('aria-live', 'polite');
        status.id = `code-example-status-${index + 1}`;

        copyButton.setAttribute('aria-describedby', status.id);
        openLink.setAttribute('aria-describedby', status.id);

        const codeText = getExampleCodeText(codeBlock.textContent);
        openLink.href = buildExampleEditorLink(codeText, editorHref, windowRef.location.href);

        copyButton.addEventListener('click', async () => {
            try {
                await copyTextToClipboard(codeText);
                copyButton.classList.add('is-copied');
                setCopyButtonContent(documentRef, copyButton, 'icon-check', 'Скопійовано');
                status.textContent = 'Код скопійовано.';
                windowRef.setTimeout(() => {
                    copyButton.classList.remove('is-copied');
                    setCopyButtonContent(documentRef, copyButton, 'icon-copy', 'Скопіювати');
                }, 1500);
            } catch {
                status.textContent = 'Не вдалося скопіювати код.';
            }
        });

        toolbar.append(copyButton, openLink);
        codeBlock.replaceWith(wrapper);
        wrapper.append(toolbar, codeBlock, status);
    });
}
