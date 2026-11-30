const { z } = require('zod');

const customerPaymentSchema = z.object({
    customer_id: z.coerce.number().nullable().optional(),
    customer_name: z.string().min(1, "Customer name is required").max(100),
    customer_mobile: z.string().optional().nullable(),
    bill_amount: z.coerce.number().min(0).optional().default(0),
    total_amount: z.coerce.number().min(0).max(10000000),
    net_amount: z.coerce.number().min(0).optional().default(0),
    sgst_amount: z.coerce.number().min(0).optional().default(0),
    cgst_amount: z.coerce.number().min(0).optional().default(0),
    advance_paid: z.coerce.number().min(0),
    payment_method: z.enum(['Cash', 'UPI', 'Cheque', 'Account Transfer', 'Both']),
    cash_amount: z.coerce.number().min(0).optional().default(0),
    upi_amount: z.coerce.number().min(0).optional().default(0),
    cheque_amount: z.coerce.number().min(0).optional().default(0),
    account_transfer_amount: z.coerce.number().min(0).optional().default(0),
    reference_number: z.string().optional().nullable(),
    description: z.string().optional().nullable(),
    discount_percent: z.coerce.number().min(0).max(100).optional().nullable().default(0),
    discount_amount: z.coerce.number().min(0).optional().nullable().default(0),
    payment_date: z.string().min(1, "Payment date is required"),
    order_lines: z.array(z.object({
        product_id: z.coerce.number().optional().nullable(),
        product_name: z.coerce.string().optional().nullable(),
        job_name: z.coerce.string().optional().nullable(),
        description: z.coerce.string().optional().nullable(),
        quantity: z.coerce.number().default(1),
        unit_price: z.coerce.number().default(0),
        total_amount: z.coerce.number().default(0),
        applied_extras: z.any().optional().default([]),
        job_id: z.coerce.number().optional().nullable(),
        category: z.coerce.string().optional().nullable(),
        subcategory: z.coerce.string().optional().nullable(),
        book_type: z.coerce.string().optional().nullable(),
        machine_id: z.coerce.number().optional().nullable()
    }).passthrough()).optional().default([]),
    job_ids: z.array(z.coerce.number()).optional().default([]),
    // Paying the balance of an existing invoice: its jobs get the payment applied
    invoice_payment_id: z.coerce.number().int().positive().optional().nullable(),
    auto_deliver: z.boolean().optional().default(false),
    // The client emails the invoice itself (with the PDF attached), so skip the server's PDF-less auto-email
    skip_auto_email: z.boolean().optional().default(false),
    coupon_code: z.string().optional().nullable(),
    book_type: z.string().optional().nullable(),
    payment_target_book: z.string().optional().nullable(),
    is_internal: z.coerce.number().optional().default(0),
    internal_department: z.string().optional().nullable(),
    branch_id: z.coerce.number().int().positive().optional().nullable()
}).refine(data => {
    if (data.advance_paid > data.total_amount && !data.customer_id) return false;
    return true;
}, {
    message: "An amount above the total requires a linked customer",
    path: ["advance_paid"]
}).refine(data => {
    if (data.payment_method === 'Both') {
        const cash = Number(data.cash_amount) || 0;
        const upi = Number(data.upi_amount) || 0;
        const total = Number(data.advance_paid) || 0;
        return Math.abs(cash + upi - total) < 0.01;
    }
    return true;
}, {
    message: "Cash + UPI must equal advance paid",
    path: ["payment_method"]
}).refine(data => {
    if (data.auto_deliver && data.advance_paid < data.total_amount * 0.99) return false;
    return true;
}, {
    message: "Walk-in customers must pay in full",
    path: ["advance_paid"]
});

module.exports = { customerPaymentSchema };
