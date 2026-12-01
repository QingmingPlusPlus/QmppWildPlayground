export function renderTemplate(template, values) {
  return template.replace(/{{(\w+)}}/g, (placeholder, name) => {
    if (!Object.hasOwn(values, name)) {
      throw new Error(`缺少模板值 ${placeholder}`);
    }

    return values[name];
  });
}
