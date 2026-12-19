# JSON Grid user guide

[Open JSON Grid](https://www.jsongrid.dev/) · [Project overview](../README.md)

## Open a response

To open a response from the clipboard, select **Paste**. You can also drag a JSON or XML file into the grid.

To check the text first, use the source editor.

1. If the editor is closed, select **Source**.
2. Replace the text with your response.
3. Select **Apply**.

If the response contains a syntax error, the previous grid stays on the screen. Correct the error in the dialog. Select **View grid**.

To restore the previous document, select **Undo paste**.

## Find a value

1. Press `/` to move to the search box.
2. Enter a key or a value.
3. To limit the search, select **Keys** or **Values**.
4. To hide other rows, select **Matches only**.

JSON Grid searches all pages of the current view. It opens the objects and arrays that contain a match. The row numbers refer to the original array.

| Task | Control |
|---|---|
| Go to the next match on the page | `Enter` |
| Go to the previous match on the page | `Shift+Enter` |
| Go to another page | **Next** or **Previous** |
| Clear the search and restore the previous view | `Escape` in the search box |
| Find text on the visible page | Browser Find |

## Examine a record

An object has a row for each key. An array of records has a column for each key.

Select a count to see the contents. For example, `{8}` identifies an object with eight fields. The symbol `[2]` identifies an array with two items.

Move the pointer over a count to see the **⋯** menu.

| Control | Function |
|---|---|
| **Focus** | Shows only this object or array. |
| **Open column** | Opens the same field in the other records. |
| **Fold column** | Closes the field in the other records. |
| **Transpose** | Changes the table from one record per row to one record per column, or the reverse. |

For an array at the top level, **Transpose** is above the grid. To return to the full document, select **root** in the path above the grid.

## Copy or change a value

1. Select the value.
2. At the bottom of the grid, select **Copy value** or **Copy path**.

To change a JSON value, double-click it. Enter the new value. Press `Enter` to keep the change or `Escape` to cancel it.

The XML source is read-only. To change XML data in the grid, select **Convert to JSON** in the source editor.

## Compare two responses

1. Open the first response.
2. In the top **⋯** menu, select **Compare documents**.
3. Replace the text in **Modified** with the second response.
4. Select **Run diff**.
5. Use the arrows to examine each change.
6. Select **Exit diff** to return to the first response.

## Export or share data

**Copy share link** includes the entire document, even when you use **Focus**. Anyone with the link can read the data. Do not share a link to confidential data.

To export only one part of the document, use this procedure.

1. Select **Focus** for the applicable object or array.
2. Open the top **⋯** menu.
3. Under **Export**, select **JSON**, **CSV**, or **XML**.

The limit for a shared document is 100,000 UTF-16 code units. The limit for the complete URL is 8,192 characters. If the document or the link exceeds its limit, export a file.

## Storage and large documents

The browser can restore the document and its focus when you reload the tab. This function requires session storage. The storage limit is 1,048,576 UTF-16 code units.

For larger documents, keep the original file. After a reload, open the file again. To remove the copy from session storage, select **Clear document**.

The grid shows a maximum of 120 rows per page before expansion. For large JSON documents, a web worker processes the data. The full document must fit in memory.

## Keyboard shortcuts

On macOS, use `Command` in place of `Ctrl`.

| Task | Keys |
|---|---|
| Paste a response in the grid | `Ctrl+V` |
| Restore the previous document outside the editor | `Ctrl+Z` |
| Copy the selected value | `Ctrl+C` |
| Copy the path if the browser permits this shortcut | `Ctrl+Shift+C` |
| Change a JSON value that has keyboard focus | `F2` |
| Apply the source or start a comparison | `Ctrl+Enter` |

## Work with multiple documents

Select **+** to open a blank document. Select a numbered tab to switch documents. Each tab remembers its applied document, source draft, focus and last replacement for Undo paste. Select the close button to discard a tab. Exit comparison mode before switching tabs.

Tabs stay in memory. Reloading keeps only the active applied document, subject to the storage limit above. Export your work before closing a tab or reloading.
