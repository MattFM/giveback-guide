/**
 * Small CSV helpers shared by the Search Console scripts.
 *
 * The data here is written by us and read by us, so this handles the subset of
 * RFC 4180 that our own files use: quoted cells, escaped quotes and CRLF.
 */

/** Parse CSV text into an array of rows. */
export function parseCsv(text) {
    const rows = [];
    let row = [];
    let field = "";
    let quoted = false;

    for (let i = 0; i < text.length; i += 1) {
        const char = text[i];
        if (quoted) {
            if (char === '"' && text[i + 1] === '"') {
                field += '"';
                i += 1;
            } else if (char === '"') {
                quoted = false;
            } else {
                field += char;
            }
        } else if (char === '"') {
            quoted = true;
        } else if (char === ",") {
            row.push(field);
            field = "";
        } else if (char === "\n") {
            row.push(field);
            rows.push(row);
            row = [];
            field = "";
        } else if (char !== "\r") {
            field += char;
        }
    }

    if (field !== "" || row.length > 0) {
        row.push(field);
        rows.push(row);
    }

    return rows.filter((entry) => entry.some((cell) => cell !== ""));
}

/** Parse CSV text whose first row is a header into objects. */
export function parseCsvObjects(text) {
    const [header, ...rows] = parseCsv(text);
    if (!header) return [];
    return rows.map((row) =>
        Object.fromEntries(header.map((name, index) => [name, row[index] ?? ""])),
    );
}

function escapeCell(value) {
    const text = value === null || value === undefined ? "" : String(value);
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Serialise objects to CSV, using `columns` as the header and field order. */
export function toCsv(columns, rows) {
    const lines = [columns.join(",")];
    for (const row of rows) {
        lines.push(columns.map((column) => escapeCell(row[column])).join(","));
    }
    return `${lines.join("\n")}\n`;
}
