import { XMLBuilder } from 'fast-xml-parser';

export const XML_BUILDER_OPTIONS = {
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  textNodeName: '#text',
  format: true,
  indentBy: '  ',
  suppressEmptyNode: true,
};

export function createXMLBuilder() {
  return new XMLBuilder(XML_BUILDER_OPTIONS);
}
