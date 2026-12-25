'use strict';

class TemplateError extends Error {
  constructor(message) {
    super(message);
    this.name = 'TemplateError';
  }
}

/**
 * Render {{var}} placeholders. Variable names: [A-Za-z_][A-Za-z0-9_.-]*
 * A missing variable is an error, never silently left in the prompt —
 * a typo'd variable name should fail the run, not ship to the model.
 */
function renderTemplate(template, vars = {}) {
  if (typeof template !== 'string') throw new TemplateError('prompt must be a string');
  return template.replace(/\{\{\s*([A-Za-z_][A-Za-z0-9_.-]*)\s*\}\}/g, (match, name) => {
    if (!Object.prototype.hasOwnProperty.call(vars, name) || vars[name] === undefined) {
      throw new TemplateError(`missing variable "{{${name}}}" — add it under vars: for this case (or defaults.vars)`);
    }
    return String(vars[name]);
  });
}

module.exports = { renderTemplate, TemplateError };
