// Saved settings with a form that builds itself from a list.

/** fields: [{ key, label, type: 'range'|'choice'|'switch', value, min, max, step, options: [[value, label]], group }] */
export function createSettings(store, fields, onChange) {
  const values = Object.fromEntries(fields.map(f => [f.key, f.value]));
  try {
    const saved = JSON.parse(localStorage.getItem(store) || '{}');
    for (const f of fields) {
      const v = saved[f.key];
      if (f.type === 'choice' ? f.options.some(([o]) => o === v) : typeof v === typeof f.value) values[f.key] = v;
    }
  } catch { /* nothing saved */ }
  const save = () => { try { localStorage.setItem(store, JSON.stringify(values)); } catch { /* no storage */ } };
  const set = (key, value) => { values[key] = value; save(); onChange?.(key, value); };

  function render(container, reset) {
    container.textContent = '';
    let group = null, box = null;
    for (const f of fields) {
      if (f.group !== group) {
        group = f.group;
        box = document.createElement('fieldset');
        const title = document.createElement('legend'); title.textContent = group; box.append(title);
        container.append(box);
      }
      const row = document.createElement('div'); row.className = 'setting';
      const label = document.createElement('label'); label.textContent = f.label; label.htmlFor = `set-${f.key}`;
      row.append(label);
      if (f.type === 'range') {
        const input = document.createElement('input'), out = document.createElement('output');
        Object.assign(input, { type: 'range', id: `set-${f.key}`, min: f.min, max: f.max, step: f.step ?? 1, value: values[f.key] });
        const show = () => { out.textContent = f.format ? f.format(Number(input.value)) : input.value; };
        input.oninput = () => { set(f.key, Number(input.value)); show(); };
        show(); row.append(input, out);
      } else {
        const chips = document.createElement('div'); chips.className = 'chips'; chips.id = `set-${f.key}`; chips.setAttribute('role', 'group');
        const options = f.type === 'switch' ? [[true, reset.on], [false, reset.off]] : f.options;
        for (const [value, text] of options) {
          const b = document.createElement('button'); b.type = 'button'; b.textContent = text;
          b.setAttribute('aria-pressed', String(values[f.key] === value));
          b.onclick = () => { set(f.key, value); for (const other of chips.children) other.setAttribute('aria-pressed', String(other === b)); };
          chips.append(b);
        }
        row.append(chips);
      }
      box.append(row);
    }
    const again = document.createElement('button'); again.type = 'button'; again.className = 'ghost'; again.textContent = reset.text;
    again.onclick = () => { for (const f of fields) set(f.key, f.value); render(container, reset); };
    container.append(again);
  }

  return { values, set, render };
}
