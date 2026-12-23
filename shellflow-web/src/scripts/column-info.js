    // =========================================================================
    // COLUMN DEFINITIONS (stakeholder meeting, 21 Dec 2026): every table heading gets a "!" tip saying
    // what goes in that column. One list for the department tables (dept-tables.js) and the MR11
    // table (mr11-ledger.js), so the wording can be checked and corrected in one place.
    // These are first drafts written from what each column holds or works out. MFE to confirm.
    // A column with no entry simply shows no tip.
    // =========================================================================
    (function () {
      // [tables, match, text]: tables is a list of table ids ('*' = every department table), match is
      // the column's key (its field, its fixed key, or its label) or a pattern for numbered columns
      const DEPT = [
        // ---- Columns shared by Planning, Production and Dispatch ----
        ['*', 'Project Shortname', "The project's short name. Planning sets it; BD can change it."],
        ['*', 'Project Name', "The project's name, from BD."],
        ['*', 'Stream', "The MR11 line's stream, with its building type where Design has set one."],
        ['*', 'Building Name', 'The towers or blocks this MR11 line covers, from BD.'],
        ['*', 'bType', "Building type of this line. Starts from Design's breakdown where there is one; it can be typed over here."],
        ['*', 'track', "How this line's output is tracked: Normal, Spec or Refurbished."],
        ['*', 'Product type', 'Product type of the MR11 line, e.g. MFE New, MFE Used, Direct, Modification or Re-Design Only.'],
        ['*', 'Formwork Type', 'Formwork type of the MR11 line, from BD.'],
        ['*', 'Total Area m2', "The line's NCA area, in m²."],
        ['*', 'Grand Total M2', "The line's NCA area, in m² (the same as Total Area)."],
        ['*', 'prodRemarks', 'Free notes on this line.'],
        ['*', 'dispRemarks', 'Free notes on this line.'],

        // ---- Production ----
        [['lineProduction'], 'producedM2', 'Total m² manufactured on this line so far, over all months. Day figures and Viacron uploads add to it.'],
        [['lineProduction'], 'Current Produced (Month)', 'm² manufactured on this line in the month shown: the sum of its day columns.'],
        [['lineProduction'], '#day', 'm² manufactured on this line on this day.'],
        [['lineProduction'], /^np\d{6}$/, 'm² of that month that were not manufactured.'],
        [['lineProduction'], 'Total not Produced', 'The Not Manufactured months shown, added up.'],
        [['lineProduction'], 'npReason', 'Why m² were not manufactured.'],

        // ---- Dispatch ----
        [['lineDispatch'], 'Produced Total M2', 'Total m² manufactured on this line so far, from the Production sheet.'],
        [['lineDispatch'], 'shippedM2', 'Total m² dispatched on this line so far, over all months.'],
        [['lineDispatch'], 'Dispatched Previous Months', 'Cumulative dispatched minus the month shown.'],
        [['lineDispatch'], 'Current Dispatched (Month)', 'm² dispatched on this line in the month shown: the sum of its day columns (Overseas: plus a month figure typed before the sheet had day columns).'],
        [['lineDispatch'], '#day', "m² dispatched on this line on this day: it left the warehouse. Type lorries and other transport here; a container's m² is added by itself on the day it left the warehouse (Containers, below). A local container goes by road to site, so there is no sailing."],
        [['lineDispatch'], '#oday', "m² dispatched on this line on this day (left the warehouse). Overseas goods always go by container, so this comes from the Containers card below: each container's m² on the day it left the warehouse."],
        [['lineDispatch'], '#sday', "m² of this line that sailed on this day (left the port), from the Containers card below: each container's m² on its ATD. The latest day with m² sailed becomes the line's ATD."],
        [['lineDispatch'], 'In Warehouse', 'm² manufactured but not dispatched yet: Manufactured Total minus Cumulative Dispatched. A minus figure means more is entered as dispatched than as manufactured.'],
        [['lineDispatch'], 'At Port', 'm² dispatched but not sailed yet: Cumulative Dispatched minus Formwork Quantity Sailed.'],
        [['lineDispatch'], 'Current Sailed (Month)', 'm² of this line that sailed in the month shown: the sum of its sailed day columns.'],
        [['lineDispatch'], 'shipMode', 'Whether this line ships locally or overseas. It decides which Dispatch view the line is in.'],
        [['lineDispatch'], 'pod', "Port of discharge: the port the goods are shipped to. The grey hint is taken from the line's containers."],
        [['lineDispatch'], 'portPct', 'How much of the line has been delivered to the port, in %.'],
        [['lineDispatch'], 'etaPol', 'Estimated arrival at the port of loading.'],
        [['lineDispatch'], /^etd[1-7]$/, 'Estimated time of departure. Each revision gets the next column.'],
        [['lineDispatch'], 'atd', 'Actual time of departure. Set from the latest sailed day; it can also be typed.'],
        [['lineDispatch'], 'sailedM2', "m² of this line that have sailed (left the port), over all months. Each container's sailing (ATD) adds to it."],
        [['lineDispatch'], 'incoterms', 'Delivery terms from BD, e.g. FOB or CIF.'],
        [['lineDispatch'], 'ctr40', "Number of 40 ft containers on this line, counted from the Containers card."],
        [['lineDispatch'], 'ctr20', "Number of 20 ft containers on this line, counted from the Containers card."],
        [['lineDispatch'], 'vessel', "Names of the feeder vessel and the mother vessel. The grey hint is taken from the line's containers."],
        [['lineDispatch'], 'totalCost', 'Total cost of shipping this line.'],
        [['lineDispatch'], 'Per M2', 'Total Cost divided by the m² sailed.'],

        // ---- Planning ----
        [['planning'], 'Project No.', "The MR11 line's project number: the project code plus its stream."],
        [['planning'], 'Remarks (from Design)', "Design's remarks for the project. Read-only here."],
        [['planning'], 'designQty', "m² ordered in the final design. Starts at Design's final quantity, or the NCA if there is none."],
        [['planning'], 'processedM2', 'Total m² processed on this line so far.'],
        [['planning'], /^pm\d{6}$/, 'm² processed on this line in the month shown.'],
        [['planning'], 'closingDate', 'Estimated closing date, so Production can see it.'],
        [['planning'], 'orderStatus', "Where the order stands: Haven't Start, Pending, On Hold or Completed."],
        [['planning'], 'PIC (from BD)', "BD's person in charge of the project."],
        [['planning'], 'Accessories (from Design)', "Design's accessories remarks. Read-only here."],
        [['planning'], 'Holing (from Design)', "Design's holing remarks. Read-only here."],
        [['planning'], 'Holing completed (from Design)', 'Date Design marked holing as completed.'],
        [['planning'], /^nproc\d{6}$/, 'm² of that month not yet processed, cumulative.'],
        [['planning'], 'Total Not Processed', 'The Not Processed months shown, added up.'],
        [['planning'], 'nprocReason', 'Why m² were not processed.'],

        // ---- Design & Shell Plan master table ----
        [['design'], 'Priority (BD)', 'The priority BD set for the project.'],
        [['design'], 'Project', 'Project name, with its short name.'],
        [['design'], 'Formwork', 'Formwork system of the project.'],
        [['design'], 'NCA m²', "The project's NCA area, in m²."],
        [['design'], 'sp-rev-select', 'Shell Plan status.'],
        [['design'], 'sp-due-date', 'Date the shell plan is expected to be approved.'],
        [['design'], 'sp-act-date', 'Date the shell plan was approved.'],
        [['design'], 'sp-ho-date', 'Date the model was shared with head office.'],
        [['design'], 'des-status', 'Formwork design status.'],
        [['design'], 'des-holing-status', 'Whether holing is completed.'],
        [['design'], 'des-holing-date', 'Date holing was completed.'],
        [['design'], 'des-acc-status', 'Where the accessories stand: To Start, Ongoing, Completed or On Hold.'],
        [['design'], 'des-acc-date', 'Date the accessories were completed.'],
        [['design'], /^[A-Z][a-z]{2} \d{2} m²$/, "m² in this month's forecast, over all the project's lines."]
      ];

      // The MR11 table: matched on the heading's text
      const MR11 = [
        ['#', 'Line number. LIVE marks the lines of the project you have open.'],
        ['Customer', 'The customer, when BD writes the name as "Country - Customer - Project".'],
        ['Project Name', 'Project name, from BD.'],
        ['Project No', "The MR11 line's project number: the project code plus its stream."],
        ['Short Name', "The project's short name, set by Planning."],
        ['Stream', 'Stream number of the MR11 line. The box glows while no tower or block is named, so the stream is only assumed.'],
        ['Building Name', 'The towers, blocks or building part this MR11 line covers.'],
        ['Countries', 'Country of the project.'],
        ['Location', 'State or town of the project.'],
        ['PIC', "BD's person in charge of the project."],
        ['Status', 'BD status: Quoted, Identified, Confirmed or On Hold.'],
        ['Products type', 'Product type of the MR11 line.'],
        ['Formwork type', 'Formwork system of the MR11 line.'],
        ['Remarks', "BD's remarks. There is no box for them on the BD page yet."],
        ['PO', 'Purchase order numbers.'],
        ['PO date', 'Date of the purchase order.'],
        ['NCA', 'Issued once BD has entered the NCA date.'],
        ['NCA date', 'Date of the NCA, from BD.'],
        ['Original NCA Qty (m2)', "The line's share of the project's first NCA, in m²."],
        ['NCA Remarks', 'Reason given for the latest NCA version.'],
        [/^Payment terms - (Balance )?Percentage/, "This payment's share of the line's value, in %."],
        [/^Payment terms - Amount/, "This payment's amount, in USD: its % of the line's value."],
        [/^Payment terms - Type/, 'How this part is paid: Advance, CAD, LC or TT.'],
        ['Selling Price (USD)', "The line's selling price, in USD per m²."],
        ['LME', 'How the LME is set for this line.'],
        ['LME Fixed / Frozen Date', 'The day BD set the LME to Fixed or Freeze, logged by the system. Blank while the LME is Variable, or if it was fixed before this date was kept.'],
        ['LME Rate (USD)', 'Contract LME rate, in USD per metric tonne.'],
        ['Incoterms', 'Delivery terms, e.g. FOB or CIF.'],
        ['Props, WPB, Waler, Acc (USD)', 'Rate for the props, WPB, waler and accessories MFE supplies, in USD per m².'],
        ['Aluminium Weight Adjusted (USD)', 'Aluminium weight adjustment, in USD per m².'],
        ['LME Adjusted (USD)', 'Price adjustment for the gap between the LME cash price and the contract LME, in USD per m².'],
        ['Freight Adjusted (USD)', 'Freight adjustment, in USD per m².'],
        ['Final Selling Price (USD)', 'Selling price plus props and the LME, aluminium and freight adjustments, in USD per m². Shown for MFE New only.'],
        ['Final Selling Price (RM)', "Final selling price in ringgit per m², at the day's European Central Bank rate, so it moves with the rate."],
        ['Other Currency (Type)', 'One more currency to show the price in. BD or an administrator picks it, once for the whole project.'],
        ['Final Selling Price (Other Currency)', "Final selling price per m² in the currency picked in the column before, at the day's rate."],
        ['Advance Received / Payment Status', 'Whether the advance has been received (CLEARED) or is still pending.'],
        ['Actual Received', 'Amount received so far, in USD.'],
        ['Payment Date', 'Date the payment was received.'],
        ['Shell Plan Status - Pending Consultant Drawings', 'Shell Plan status.'],
        ['Shell Plan Approved Date', 'Date the shell plan was approved.'],
        ['Formwork Design Status', 'Formwork design status.'],
        ['Actual Formwork Order Completion Date', 'Date the formwork design was completed.'],
        ['Total Quantity Ordered (m2)', 'Final design quantity ordered, in m². The box glows until Design enters it.'],
        ['Total Processed (m2)', 'Total m² processed so far.'],
        ['Processed Date', 'Latest date m² were processed.'],
        ['Total Produced (m2)', 'Total m² produced so far.'],
        ['Produced Date', 'Latest date m² were produced.'],
        ['Total Dispatch (m2)', 'Total m² dispatched so far.'],
        ['Dispatch Date', 'Latest dispatch date.'],
        ['Formwork Quantity Sailed (m2)', 'm² that have sailed (left the port).'],
        ['ETD/ATD', 'Estimated or actual time of departure.'],
        // Month columns tell ACTUAL (ended) months from F'CAST ones: see mr11ColInfo
        [/^[A-Z][a-z]{2}-\d{2} \(m2\)$/, { ACTUAL: "m² dispatched on this line in this month, from the Dispatch sheet: a month that has ended shows what was really sent, not the forecast. Hover a figure to see BD's forecast.", FCAST: "BD's forecast m² for this month." }],
        [/^Total 20\d\d \(m2\)$/, "The year's months added up: m² dispatched for the months that have ended, BD's forecast for the rest."],
        ['Unutilized (m2)', 'Total quantity ordered, less the 2026 and 2027 totals.']
      ];

      const hit = (match, key) => (match instanceof RegExp ? match.test(key) : match === key);
      // A department table column: its field, fixed key or label (day columns share one entry)
      window.colInfo = (tableId, c) => {
        if (!c) return '';
        const keys = c.day ? [c.sday ? '#sday' : c.oday ? '#oday' : '#day'] : [c.f, c.key, c.label].filter(Boolean);
        const row = DEPT.find(([tables, match]) => (tables === '*' || tables.includes(tableId)) && keys.some(k => hit(match, k)));
        return row ? row[2] : '';
      };
      // kind: 'ACTUAL' or "F'CAST", from a month column's tag; a month entry holds one text for each
      window.mr11ColInfo = (head, kind) => {
        const row = MR11.find(([match]) => hit(match, head));
        if (!row) return '';
        return typeof row[1] === 'object' ? row[1][kind === 'ACTUAL' ? 'ACTUAL' : 'FCAST'] : row[1];
      };
      // The "!" for a heading, or nothing
      window.colTip = text => (text && window.tip ? window.tip(text, 'What goes here') : '');
      // A heading and its tip kept together, so the tip stays beside the words when a narrow heading wraps
      window.withColTip = (headHtml, text) => (text && window.tip ? `<span class="sf-th-wrap">${headHtml}${colTip(text)}</span>` : headHtml);
    })();
