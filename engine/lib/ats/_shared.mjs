// Reads and fills application forms. One reader for the three known sites, built from their live markup
// (tests/fixtures/forms copies it). It fills fields and never sends a form.

const settle = (page) => page.waitForTimeout(100); // React and react-select update after the event

export async function fillText(page, label, value) {
  if (!value) return false;
  try {
    const field = page.getByRole('textbox', { name: label, exact: false }).first();
    if (!(await field.count())) return false;
    await field.fill(value, { timeout: 3000 });
    return true;
  } catch {
    return false;
  }
}

export async function attachTo(page, selector, filePath) {
  if (!filePath) return false;
  try {
    const input = page.locator(selector).first();
    if (!(await input.count())) return false;
    await input.setInputFiles(filePath);
    return true;
  } catch (err) {
    console.warn(`    (attach failed: ${err.message.split('\n')[0]})`);
    return false;
  }
}

// Runs in the page. One entry per question block, with `empty` saying whether it still needs an answer.
function readForm() {
  const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const blocks = ['[data-field-path]', 'li.application-question', '#application-form .field-wrapper'].map((s) => [...document.querySelectorAll(s)]).find((b) => b.length) || [];
  const fields = [];
  for (const block of blocks) {
    const inputs = [...block.querySelectorAll('input:not([type=hidden]), textarea, select')];
    if (!inputs.length) continue;
    // In this order: Lever wraps the whole block in a <label>, so the first match in the page is too much text.
    const labelEl = ['.ashby-application-form-question-title', '.application-label .text', '.application-label', '.upload-label', '.checkbox__description', 'label', 'legend'].map((sel) => block.querySelector(sel)).find(Boolean);
    const raw = clean(labelEl?.textContent);
    const label = raw.replace(/[\s*✱]+$/, '');
    if (!label) continue;
    const buttons = [...block.querySelectorAll('button[data-option]')];
    const first = inputs[0];
    const optionText = (el) => clean(el.labels?.[0]?.textContent || el.value);
    const f = { id: block.dataset.fieldPath || first.name || first.id, label, type: 'text', options: [], empty: inputs.every((i) => !i.value) };
    f.required = raw !== label || inputs.some((i) => i.required || i.getAttribute('aria-required') === 'true') || /_required/.test(labelEl.className);
    if (buttons.length) {
      Object.assign(f, { type: 'select', options: buttons.map((b) => clean(b.textContent)), empty: !buttons.some((b) => b.getAttribute('aria-pressed') === 'true') });
    } else if (first.type === 'file') {
      Object.assign(f, { type: 'file', empty: !first.files.length });
    } else if (first.tagName === 'SELECT') {
      Object.assign(f, { type: 'select', options: [...first.options].filter((o) => o.value).map((o) => clean(o.textContent)) });
    } else if (first.type === 'radio' || first.type === 'checkbox') {
      Object.assign(f, { type: first.type === 'radio' ? 'select' : 'multi', options: inputs.map(optionText), empty: !inputs.some((i) => i.checked) });
    } else if (first.getAttribute('role') === 'combobox') {
      f.type = 'select'; // its options exist only while the menu is open
      if (block.querySelector('.select__control')) f.empty = !!block.querySelector('.select__placeholder');
    } else if (first.tagName === 'TEXTAREA') f.type = 'textarea';
    fields.push(f);
  }
  return fields;
}

/** Every question on the open form: { id, label, type, options, required }. */
export async function readQuestions(page) {
  return (await page.evaluate(readForm)).map(({ id, label, type, options, required }) => ({ id, label, type, options, required }));
}

/** Labels of the questions that still have no answer. */
export async function emptyFields(page) {
  return [...new Set((await page.evaluate(readForm)).filter((f) => f.empty).map((f) => f.label))];
}

// Ticks the options named in `wanted`. Returns true only if every one exists and ends up chosen.
const choose = (controls, wanted, click) =>
  controls.evaluateAll(
    (els, [names, doClick]) => {
      const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
      const text = (el) => clean(el.dataset.option ? el.textContent : el.labels?.[0]?.textContent || el.value);
      const on = (el) => (el.dataset.option ? el.getAttribute('aria-pressed') === 'true' : el.checked);
      const targets = names.map((n) => els.find((el) => (el.dataset.option || el.type === 'radio' || el.type === 'checkbox') && text(el) === n));
      if (targets.some((t) => !t)) return false;
      if (doClick) for (const t of targets) if (!on(t)) t.click();
      return targets.every(on);
    },
    [wanted, click],
  );

async function fillOne(page, { question, answer }) {
  const id = JSON.stringify(question.id);
  const block = page.locator(`[data-field-path=${id}]`);
  const controls = (await block.count()) ? block.locator('input, textarea, select, button[data-option]') : page.locator(`:is(input, textarea, select):is([name=${id}], [id=${id}])`); // a checkbox group's box shares the id
  const control = controls.first();
  if (!(await control.count())) return false;
  const wanted = [].concat(answer).map(String);
  const kind = await control.evaluate((e) => (e.dataset.option || e.type === 'radio' || e.type === 'checkbox' ? 'choice' : e.tagName === 'SELECT' ? 'select' : e.getAttribute('role') === 'combobox' ? 'combobox' : e.type === 'file' ? 'file' : 'text'));

  if (kind === 'file') return false;
  if (kind === 'choice') {
    if (!(await choose(controls, wanted, false))) await choose(controls, wanted, true);
    await settle(page);
    return choose(controls, wanted, false);
  }
  if (kind === 'select') {
    await control.selectOption({ label: wanted[0] }, { timeout: 2000 });
    return (await control.evaluate((e) => e.selectedOptions[0]?.textContent.replace(/\s+/g, ' ').trim())) === wanted[0];
  }
  if (kind === 'combobox') {
    for (const w of wanted) {
      await control.click({ timeout: 3000 });
      await control.fill(w, { timeout: 3000 });
      try {
        await page.getByRole('option', { name: w, exact: true }).first().click({ timeout: 3000 });
      } catch (err) {
        await control.fill('').catch(() => {});
        await control.press('Escape').catch(() => {});
        throw err;
      }
    }
    await settle(page);
    const shown = await control.evaluate((e) => (e.closest('.select__control')?.textContent || '') + e.value);
    return wanted.every((w) => shown.replace(/\s+/g, ' ').includes(w));
  }
  await control.fill(wanted.join(', '), { timeout: 3000 });
  return (await control.inputValue()) === wanted.join(', ');
}

/** Puts approved answers into the form. An answer counts as filled only if the form shows it afterwards. */
export async function fillAnswers(page, answers) {
  const filled = [];
  const missed = [];
  for (const a of answers) ((await fillOne(page, a).catch(() => false)) ? filled : missed).push(a.question.label);
  return { filled, missed };
}
