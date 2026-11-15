// The JSON export (EXP-1, Stage 9 Part B, plan decision 4): the export model as it is, a versioned
// envelope with every field and no pixels, in the order of the model (format, version, files, the
// "Left out" block, the date, the settings, the summary, the count shown, the hidden counts, the
// notices, what is not compared, the changes and the groups).
import type { ExportModel } from './model.ts';

export const toJson = (model: ExportModel): string => `${JSON.stringify(model, null, 2)}\n`;

export const jsonBlob = (model: ExportModel): Blob => new Blob([toJson(model)], { type: 'application/json' });
