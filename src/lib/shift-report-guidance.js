export const SHIFT_REPORT_GUIDE = {
  en: [
    { target: 'shift-info', title: 'Shift information', body: 'Choose the business date and Morning or Night shift, then enter the start and end times. The bakery comes from your signed-in account; you do not need to choose a branch. Drafts are not final until submitted.' },
    { target: 'sales-images', title: 'Sales images', body: 'Choose a JPG, PNG, or WebP image up to 10 MB, then save it to attach it to this report. You can preview or remove the image. AI extraction is coming later and is not active; enter the report manually.' },
    { target: 'product-breakdown', title: 'Product and inventory breakdown', body: 'For each product, record beginning stock, production, pull-outs, delivery out or peddler, returns in, ending balance, and unit price. Available = beginning + produced + returns in − pull-outs − deliveries out. Quantity sold = available − ending balance. Sales amount = quantity sold × unit price. Example: 20 + 30 + 0 − 2 − 3 = 45 available; with 5 remaining, 40 were sold. At ₱10 each, sales are ₱400. Investigate negative quantities; they are never changed to zero.' },
    { target: 'sales-payments', title: 'Sales and payments', body: 'Enter gross Cash, GCash, Maya, Card, bank transfer, and other non-cash amounts before separately recording refunds and discounts. Declared adjustments are listed separately. Compare product sales with gross payment totals; the form shows any difference without changing either amount.' },
    { target: 'expenses-cash', title: 'Expenses and cash reconciliation', body: 'Record each expense and whether it came from the drawer or another source. Enter opening cash, cash refunds paid, cash movements, and the actual closing count. The system calculates expected closing cash and the variance using the existing rules. A shortage or overage needs review and is not proof of misconduct.' },
    { target: 'review-submit', title: 'Review and submit', body: 'Review totals, resolve highlighted fields, and explain negative inventory quantities or cash variances where required. Save Draft to continue later. Submit Shift Report sends the current revision for review; a draft is not finalized. Reviewers cannot approve their own report, and approved reports follow the existing correction process.' },
  ],
  ceb: [
    { target: 'shift-info', title: 'Impormasyon sa shift', body: 'Pilia ang petsa ug Morning o Night shift, dayon isulod ang oras sa pagsugod ug pagtapos. Awtomatikong kuhaon ang panaderya gikan sa imong account; dili ka mopili og branch. Dili pa final ang draft hangtod isumite.' },
    { target: 'sales-images', title: 'Mga hulagway sa baligya', body: 'Pilia ang JPG, PNG, o WebP nga hulagway nga hangtod 10 MB, dayon i-save aron maapil sa report. Mahimo nimo kini tan-awon o tangtangon. Wala pa aktibo ang AI extraction; isulod ang datos sa mano-mano.' },
    { target: 'product-breakdown', title: 'Produkto ug imbentaryo', body: 'Sa matag produkto, isulat ang sinugdanang stock, gihimo, pull-out, gidala sa delivery o peddler, mibalik, nahibilin sa katapusan, ug presyo kada yunit. Available = sinugdanan + gihimo + mibalik − pull-out − delivery. Sold = available − nahibilin. Pananglitan: 20 + 30 + 0 − 2 − 3 = 45; kung 5 ang nahibilin, 40 ang nabaligya. Sa ₱10 kada usa, ₱400 ang baligya. Susiha ang negatibong gidaghanon; dili kini himuong sero.' },
    { target: 'sales-payments', title: 'Baligya ug bayad', body: 'Isulod una ang gross nga Cash, GCash, Maya, Card, bank transfer, ug ubang non-cash nga bayad. Irekord nga bulag ang refund ug discount. Bulaga usab ang mga adjustment. Itandi ang baligya sa produkto sa total nga bayad; ipakita sa porma ang kalainan apan dili usbon ang mga kantidad.' },
    { target: 'expenses-cash', title: 'Gasto ug cash reconciliation', body: 'Irekord ang gasto ug kung gikan ba kini sa kaha o laing tinubdan. Isulod ang opening cash, cash refund, lihok sa cash, ug aktuwal nga ihap sa katapusan. Kwentahon sa sistema ang expected closing cash ug kalainan sumala sa kasamtangang lagda. Kinahanglan susihon ang kulang o sobra; dili kini pamatuod sa sayop nga binuhatan.' },
    { target: 'review-submit', title: 'Susiha ug isumite', body: 'Susiha ang totals, ayuha ang gipasiugdang mga field, ug ipasabut ang negatibong inventory o kalainan sa cash kung gikinahanglan. I-save ang Draft aron ipadayon unya. Ang Submit Shift Report mopadala sa kasamtangang revision alang sa review; dili final ang draft. Dili mahimong moapruba ang naghimo sa iyang kaugalingong report.' },
  ],
};

export const FIELD_HELP = {
  beginning: { en: 'Quantity of this product available when the shift started. It may come from the previous shift’s closing stock.', ceb: 'Gidaghanon sa produkto nga anaa sa pagsugod sa shift. Mahimong gikan kini sa closing stock sa miaging shift.' },
  produced: { en: 'New products made or added to available stock during this shift.', ceb: 'Bag-ong produkto nga gihimo o gidugang sa stock atol niining shift.' },
  pullOuts: { en: 'Products removed from available stock for reasons other than sales. Record the actual quantity removed.', ceb: 'Mga produkto nga gikuha sa stock tungod sa rason gawas sa baligya. Isulat ang aktuwal nga gidaghanon.' },
  deliveryOut: { en: 'Products sent to a delivery route, peddler, or another location. Do not count these as direct bakery sales unless your workflow records them as sold.', ceb: 'Mga produkto nga gidala sa delivery, peddler, o laing lugar. Ayaw iapil isip direktang baligya sa panaderya gawas kon gi-record kini nga nabaligya.' },
  returnsIn: { en: 'Products returned to available stock during this shift.', ceb: 'Mga produkto nga mibalik sa available stock atol niining shift.' },
  endingBalance: { en: 'Actual remaining quantity counted at the end of the shift.', ceb: 'Aktuwal nga gidaghanon nga nahibilin sa pagtapos sa shift.' },
  quantitySold: { en: 'Calculated automatically from recorded stock movements and remaining stock.', ceb: 'Awtomatikong kwentahon gikan sa lihok sa stock ug nahibiling gidaghanon.' },
  unitPrice: { en: 'Selling price per unit used to calculate the product’s sales value.', ceb: 'Presyo sa matag yunit nga gamiton sa pagkalkula sa kantidad sa baligya.' },
  openingExplanation: { en: 'Explain the source of the starting quantity when no previous shift record is available.', ceb: 'Ipasabot kung asa gikan ang sinugdanang gidaghanon kon walay record sa miaging shift.' },
  discrepancy: { en: 'Explain why the calculated inventory or sales quantity is unusual.', ceb: 'Ipasabot nganong dili kasagaran ang nakwenta nga inventory o gidaghanon sa baligya.' },
  refunds: { en: 'Total customer refunds across all payment methods.', ceb: 'Kinatibuk-ang refund sa kustomer sa tanang pamaagi sa bayad.' },
  cashRefunds: { en: 'Part of customer refunds paid from the shift’s cash drawer. This cannot exceed total recorded refunds.', ceb: 'Bahín sa refund nga gibayran gikan sa kaha sa shift. Dili kini molapas sa kinatibuk-ang refund.' },
  openingCash: { en: 'Actual cash float available in the drawer when the shift began.', ceb: 'Aktuwal nga cash nga anaa sa kaha sa pagsugod sa shift.' },
  countedCash: { en: 'Cash physically counted in the drawer at the end of the shift.', ceb: 'Cash nga aktuwal nga giihap sa kaha sa pagtapos sa shift.' },
  cashierExplanation: { en: 'Explanation for a cash shortage or overage that requires investigation.', ceb: 'Ipasabot ang kakulang o sobra sa cash nga kinahanglan susihon.' },
};

/** @type {import('react').Reducer<{ open: boolean, step: number }, { type: string, lastStep?: number }>} */
export function walkthroughReducer(state, action) {
  if (action.type === 'open' || action.type === 'restart') return { open: true, step: 0 };
  if (action.type === 'close' || action.type === 'skip' || action.type === 'finish') return { ...state, open: false };
  if (action.type === 'next') return { ...state, step: Math.min(state.step + 1, action.lastStep) };
  if (action.type === 'previous') return { ...state, step: Math.max(0, state.step - 1) };
  return state;
}
