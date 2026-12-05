import type { ToolPageLoaders } from "../_tools/tool-page-types";

import { calculatorsToolPages } from "../_tools/calculators/tool-pages";
import { dataToolPages } from "../_tools/data/tool-pages";
import { designToolPages } from "../_tools/design/tool-pages";
import { developerEncodingToolPages } from "../_tools/developer/encoding-tool-pages";
import { developerWebToolPages } from "../_tools/developer/web-tool-pages";
import { filesToolPages } from "../_tools/files/tool-pages";
import { imagesBatchToolPages } from "../_tools/images/batch-tool-pages";
import { imagesEditingToolPages } from "../_tools/images/editing-tool-pages";
import { imagesGeneratorsToolPages } from "../_tools/images/generators-tool-pages";
import { mediaToolPages } from "../_tools/media/tool-pages";
import { pdfDocumentsToolPages } from "../_tools/pdf/documents-tool-pages";
import { pdfPagesToolPages } from "../_tools/pdf/pages-tool-pages";
import { securityToolPages } from "../_tools/security/tool-pages";
import { socialToolPages } from "../_tools/social/tool-pages";
import { textToolPages } from "../_tools/text/tool-pages";
import { utilitiesToolPages } from "../_tools/utilities/tool-pages";

export const toolPageLoaders: ToolPageLoaders = {
  ...imagesEditingToolPages,
  ...imagesBatchToolPages,
  ...imagesGeneratorsToolPages,
  ...pdfPagesToolPages,
  ...pdfDocumentsToolPages,
  ...mediaToolPages,
  ...dataToolPages,
  ...developerEncodingToolPages,
  ...developerWebToolPages,
  ...textToolPages,
  ...designToolPages,
  ...filesToolPages,
  ...calculatorsToolPages,
  ...utilitiesToolPages,
  ...socialToolPages,
  ...securityToolPages,
};
