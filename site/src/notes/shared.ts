// Notes left on the bulletin board, each a square drawing: the shape shared by the
// site, the admin page and the API (functions/api/). A drawing is SIZE × SIZE
// pixels, row by row, one character each: "0" is bare paper, "1"… an index into INKS.

export const SIZE = 128;
export const PER_PAGE = 21; // notes on the board at once
export const PAPER = "#fbf236";
export const INKS = ["#222034", "#ac3232", "#5b6ee1", "#6abe30"]; // DB32 black, red, blue, green

export interface Note {
  id: number;
  drawing: string;
  created: number; // ms since 1970
}

export interface NotesPage {
  notes: Note[];
  page: number;
  pages: number;
}

export const blankDrawing = () => "0".repeat(SIZE * SIZE);

/** What's wrong with a new note, or null if it can be posted. */
export function problem(drawing: unknown): string | null {
  if (typeof drawing !== "string" || drawing.length !== SIZE * SIZE || !new RegExp(`^[0-${INKS.length}]*$`).test(drawing))
    return "Malformed drawing.";
  if (!/[^0]/.test(drawing)) return "The note is blank.";
  return null;
}
