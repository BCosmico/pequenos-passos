import './community.css';

export const communityStrings = {
  pt: {
    share: 'Partilhar', localOnly: 'Podes copiar ou partilhar a tua nota. Ainda não recebemos comentários no site. Evita dados pessoais.',
    contributions: 'Comentários e correções', experience: 'O que gostavas de ter sabido antes da visita?',
    notice: 'Abre um rascunho na tua aplicação de email. Revê e envia a mensagem. O comentário pode ser publicado após revisão, sem o teu endereço. Não incluas nomes, contactos ou dados de crianças.',
    copy: 'Copiar mensagem', copied: 'Mensagem copiada', manual: 'Seleciona e copia o texto abaixo.',
    draft: 'Abrir email', note: 'Comentário ou correção', skip: 'Não sei', yes: 'Sim', no: 'Não',
    hasParking: 'Estacionamento', hasShade: 'Sombra', hasAccess: 'Entrada com carrinho', hasCafe: 'Café ou quiosque',
    reportComment: 'Pedir remoção', optional: 'Detalhes opcionais', issue: 'Contribuição', feedback: 'Escreve um comentário ou indica uma característica.',
  },
  en: {
    share: 'Share', localOnly: 'You can copy or share your note. This site cannot receive comments yet. Avoid personal information.',
    contributions: 'Comments and corrections', experience: 'What would you have liked to know before visiting?',
    notice: 'Opens a draft in your email app. Review and send it there. We may publish your comment after review, without your email address. Leave out names, contact details and information about children.',
    copy: 'Copy message', copied: 'Message copied', manual: 'Select and copy the text below.',
    draft: 'Open email app', note: 'Comment or correction', skip: 'Unsure', yes: 'Yes', no: 'No',
    hasParking: 'Parking', hasShade: 'Shade', hasAccess: 'Stroller entrance', hasCafe: 'Café or kiosk',
    reportComment: 'Request removal', optional: 'Optional details', issue: 'Contribution', feedback: 'Write a comment or select a feature.',
  },
};

type Comments = Record<string, {date: string, text: string}[]>;
const fields = ['hasParking', 'hasShade', 'hasAccess', 'hasCafe'] as const;

// Public by design. Leave empty until a monitored mailbox is available.
const contact = import.meta.env.PUBLIC_CONTACT_EMAIL?.trim() || '';
function emailLink(title: string, body: string) {
  return `mailto:${contact}?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
}

// Drafts live in memory only (never localStorage), so a list re-render keeps them but a reload clears them.
type Draft = { open: boolean; text: string; fields: Record<string, string> };
const drafts = new Map<string, Draft>();
const draftOf = (id: string) => { let d = drafts.get(id); if (!d) drafts.set(id, d = { open: false, text: '', fields: {} }); return d; };

export function mountCommunity(root: ParentNode, comments: Comments, lang: string) {
  const t = lang === 'en' ? communityStrings.en : communityStrings.pt;
  root.querySelectorAll<HTMLElement>('[data-community]').forEach(host => {
    const id = host.dataset.community!;
    const entries = comments[id] ?? [];
    const panel = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = t.contributions + (entries.length ? ` (${entries.length})` : '');
    panel.append(summary);
    host.replaceChildren(panel);

    // Build the editor only when requested. User text never enters HTML.
    panel.addEventListener('toggle', () => {
      draftOf(id).open = panel.open;
      if (!panel.open || panel.querySelector('form')) return;
      for (const {date, text} of entries) {
        const article = document.createElement('article');
        const time = document.createElement('time');
        time.dateTime = date;
        time.textContent = new Date(date + 'T12:00Z').toLocaleDateString(lang === 'en' ? 'en-GB' : 'pt-PT', {timeZone:'Europe/Lisbon'});
        const message = document.createElement('p');
        message.textContent = text;
        const report = document.createElement('a');
        report.textContent = t.reportComment;
        report.href = emailLink(`${t.reportComment} · ${id}`, date + '\n' + text.slice(0, 60));
        report.rel = 'noopener noreferrer';
        article.append(time, message);
        if (contact) article.append(report);
        panel.append(article);
      }
      const form = document.createElement('form');
      form.innerHTML = `<label>${t.note}<textarea rows="3" maxlength="500" placeholder="${t.experience}"></textarea></label>
        <fieldset><legend>${t.optional}</legend>${fields.map(key => `<label>${t[key]}
          <select name="${key}"><option value="">${t.skip}</option><option>${t.yes}</option><option>${t.no}</option></select>
          </label>`).join('')}</fieldset>
        <p class="meta">${contact ? t.notice : t.localOnly} <strong></strong></p><p role="alert" hidden>${t.feedback}</p>
        <div class="row"><button class="chip" type="submit">${contact ? t.draft : t.share} ↗</button>
        <button class="ghost" type="submit" value="copy">${t.copy}</button></div>
        <output></output>`;
      form.querySelector('strong')!.textContent = contact;
      const saved = draftOf(id);
      form.querySelector('textarea')!.value = saved.text;
      for (const key of fields) (form.elements.namedItem(key) as HTMLSelectElement).selectedIndex = Number(saved.fields[key] ?? 0);
      form.addEventListener('input', () => { saved.text = form.querySelector('textarea')!.value; });
      form.addEventListener('change', () => { for (const key of fields) saved.fields[key] = String((form.elements.namedItem(key) as HTMLSelectElement).selectedIndex); });
      form.querySelector<HTMLButtonElement>('.chip')!.hidden = !contact && !navigator.share;
      form.addEventListener('submit', async event => {
        event.preventDefault();
        const output = form.querySelector('output')!;
        output.replaceChildren();
        const lines = [form.querySelector('textarea')!.value.trim()].filter(Boolean);
        for (const key of fields) {
          const value = (form.elements.namedItem(key) as HTMLSelectElement).value;
          if (value) lines.push(`${t[key]} · ${value}`);
        }
        form.querySelector<HTMLElement>('[role=alert]')!.hidden = !!lines.length;
        if (!lines.length) return;
        const name = host.closest('.card')?.querySelector('h3')?.textContent ?? '';
        const subject = `${t.issue} · ${id}`;
        const body = [name, ...lines].join('\n\n');
        const message = subject + '\n' + body;
        const copy = (event.submitter as HTMLButtonElement)?.value === 'copy';
        if (!copy && contact) {
          window.location.href = emailLink(subject, body);
          return;
        }
        if (!copy && navigator.share) {
          try { await navigator.share({text: message}); return; }
          catch (error) {
            if (error instanceof Error && error.name === 'AbortError') return;
          }
        }
        try {
          await navigator.clipboard.writeText(message);
          output.textContent = t.copied;
        } catch {
          const field = document.createElement('textarea');
          field.readOnly = true;
          field.value = message;
          field.setAttribute('aria-label', t.copy);
          output.append(t.manual, field);
          field.select();
        }
      });
      panel.append(form);
    });
    // Re-opens a panel that was open before the list was rebuilt.
    if (drafts.get(id)?.open) panel.open = true;
  });
}
