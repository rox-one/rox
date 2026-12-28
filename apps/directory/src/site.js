// Runs in the browser. The pages read fine without it.
for (const button of document.querySelectorAll('[data-copy]')) {
  const label = button.textContent;
  button.setAttribute('aria-live', 'polite');
  button.addEventListener('click', async () => {
    const source = document.getElementById(button.dataset.copy);
    try {
      await navigator.clipboard.writeText(source.textContent);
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
  const given = fields.filter((field) => field.checked).length;
  document.querySelector('[data-none]').hidden = given > 0;
  document.querySelector('.count').textContent =
    `Записей: ${given} из ${fields.length}`;
};
for (const field of fields) field.addEventListener('change', showGiven);
// Browsers restore the ticks after a reload or a step back, some of them only
// after this script has run. The list has to follow them.
if (fields.length) addEventListener('pageshow', showGiven);

const menu = document.querySelector('.phone-menu');
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || !menu.open) return;
  menu.open = false;
  menu.querySelector('summary').focus();
});
document.addEventListener('click', (event) => {
  if (menu.open && !menu.contains(event.target)) menu.open = false;
});
