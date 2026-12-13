import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { PurchaseOrder } from '../types/erp';
import { formatDateIN } from './format';

export function exportRowsToExcel(
  rows: Record<string, string | number>[],
  sheetName: string,
  fileName: string
) {
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  XLSX.writeFile(wb, `${fileName}.xlsx`);
}

export function exportTableToPDF(
  title: string,
  headers: string[],
  body: (string | number)[][],
  fileName: string
) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 842, 48, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(13);
  doc.text(`BharatiRetail Procurement ERP — ${title}`, 32, 29);
  doc.setFontSize(8.5);
  doc.text(`Generated: ${formatDateIN(new Date())} | Currency: INR`, 640, 29);

  autoTable(doc, {
    startY: 62,
    head: [headers],
    body,
    styles: { fontSize: 7.5, cellPadding: 4, font: 'helvetica' },
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255] },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  doc.save(`${fileName}.pdf`);
}

export function downloadPurchaseOrderPDF(po: PurchaseOrder) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 595, 68, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.text('PURCHASE ORDER', 36, 32);
  doc.setFontSize(9.5);
  doc.text(`BharatiRetail Procurement ERP  |  ${po.poNumber}`, 36, 50);
  doc.text(po.taxType === 'INTRA_STATE' ? 'INTRA-STATE GST' : 'INTER-STATE GST', 460, 32);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(8.5);
  doc.text(`PO Number: ${po.poNumber}`, 36, 88);
  doc.text(`PO Date: ${formatDateIN(po.poDate)}`, 36, 102);
  doc.text(`Expected Delivery: ${formatDateIN(po.expectedDeliveryDate)}`, 36, 116);
  doc.text(`Approval Status: ${po.approvalStatus.replaceAll('_', ' ')}`, 36, 130);
  doc.text(`Buyer: ${po.buyerName}`, 36, 144);

  doc.text(`Vendor: ${po.vendorName} (${po.vendorCode})`, 300, 88, { maxWidth: 260 });
  doc.text(`Vendor GSTIN: ${po.vendorGstin}`, 300, 102);
  doc.text(`Payment Terms: ${po.paymentTerms}`, 300, 116);
  doc.text(`Delivery Terms: ${po.deliveryTerms || 'Door Delivery'}`, 300, 130);
  doc.text(`Plant / Store: ${po.plantCode} — ${po.locationName}`, 300, 144, { maxWidth: 260 });

  doc.setDrawColor(226, 232, 240);
  doc.line(36, 156, 559, 156);

  doc.setFontSize(8);
  doc.text(`Billing Address: ${po.billingAddress}`, 36, 170, { maxWidth: 245 });
  doc.text(`Delivery Address: ${po.deliveryAddress}`, 300, 170, { maxWidth: 255 });

  autoTable(doc, {
    startY: 205,
    head: [['SKU', 'Product Name', 'HSN', 'UOM', 'Qty', 'Free', 'Rate', 'Disc%', 'GST%', 'Taxable', 'Total']],
    body: po.items.map((it) => [
      it.sku,
      it.productName,
      it.hsnCode,
      it.uom,
      String(it.orderedQty),
      String(it.freeQty),
      it.unitPrice.toFixed(2),
      `${it.discountPct}%`,
      `${it.gstPct}%`,
      it.taxableValue.toFixed(2),
      it.lineTotal.toFixed(2),
    ]),
    styles: { fontSize: 7.2, cellPadding: 3 },
    headStyles: { fillColor: [37, 99, 235] },
    columnStyles: {
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right' },
      7: { halign: 'right' },
      8: { halign: 'right' },
      9: { halign: 'right' },
      10: { halign: 'right' },
    },
  });

  const finalY =
    (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 420;
  let y = finalY + 22;

  const summaryRows: Array<[string, string]> = [
    ['Gross Product Value', `Rs. ${po.grossAmount.toFixed(2)}`],
    ['Total Discount', `- Rs. ${po.discountAmount.toFixed(2)}`],
    ['Taxable Amount', `Rs. ${po.taxableAmount.toFixed(2)}`],
    ['CGST', `Rs. ${po.cgstAmount.toFixed(2)}`],
    ['SGST', `Rs. ${po.sgstAmount.toFixed(2)}`],
    ['IGST', `Rs. ${po.igstAmount.toFixed(2)}`],
    ['Freight & Other Charges', `Rs. ${(po.freightCharges + po.otherCharges).toFixed(2)}`],
    ['Round Off', `Rs. ${po.roundOff.toFixed(2)}`],
    ['FINAL PO AMOUNT (INR)', `Rs. ${po.totalPoValue.toFixed(2)}`],
  ];

  doc.setFontSize(8.5);
  summaryRows.forEach(([label, val], idx) => {
    if (idx === summaryRows.length - 1) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
    }
    doc.text(label, 355, y);
    doc.text(val, 559, y, { align: 'right' });
    y += 14;
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  let leftY = finalY + 22;
  if (po.specialInstructions) {
    doc.text(`Special Instructions: ${po.specialInstructions}`, 36, leftY, { maxWidth: 290 });
    leftY += 26;
  }
  if (po.qualityRequirements) {
    doc.text(`Quality Requirements: ${po.qualityRequirements}`, 36, leftY, { maxWidth: 290 });
    leftY += 26;
  }
  if (po.remarks) {
    doc.text(`Remarks: ${po.remarks}`, 36, leftY, { maxWidth: 290 });
  }

  doc.save(`${po.poNumber}.pdf`);
}
