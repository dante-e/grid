import { parseJSON } from './json.js';
import { inferSchema } from './schema.js';
import { project } from './projection.js';

let root;
const cache = new Map();
self.onmessage = ({ data }) => {
  try {
    if (data.schema) {
      self.postMessage({ id: data.id, view: inferSchema(root), meta: [] });
      return;
    }
    if (data.text !== undefined) root = parseJSON(data.text);
    self.postMessage({ id: data.id, ...project(root, data, cache) });
  } catch (error) {
    self.postMessage({ id: data.id, error: error.message });
  }
};
