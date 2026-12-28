// Runs in the browser. The pages read fine without it.
for (const button of document.querySelectorAll('[data-copy]')) {
  const label = button.textContent;
  button.setAttribute('aria-live', 'polite');
  button.addEventListener('click', async () => {
    const source = document.getElementById(button.dataset.copy);
    // A list is copied with its numbers: the exercise refers to them.
    const text =
      source.tagName === 'OL'
        ? [...source.children]
            .map((line, index) => `${index + 1}. ${line.textContent}`)
            .join('\n')
        : source.textContent;
    try {
      await navigator.clipboard.writeText(text);
      button.textContent = 'Скопировано';
    } catch {
      getSelection().selectAllChildren(source);
      button.textContent = 'Выделено, скопируйте сами';
    }
    setTimeout(() => {
      button.textContent = label;
    }, 2500);
  });
}

const fields = [...document.querySelectorAll('[data-field]')];
const showGiven = () => {
  for (const field of fields)
    document.querySelector(`[data-given="${field.dataset.field}"]`).hidden =
      !field.checked;
  document.querySelector('[data-none]').hidden = fields.some(
    (field) => field.checked
  );
};
for (const field of fields) field.addEventListener('change', showGiven);
// Browsers restore the ticks after a reload, the list has to follow them.
if (fields.length) showGiven();

const menu = document.querySelector('.phone-menu');
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || !menu.open) return;
  menu.open = false;
  menu.querySelector('summary').focus();
});
document.addEventListener('click', (event) => {
  if (menu.open && !menu.contains(event.target)) menu.open = false;
});
