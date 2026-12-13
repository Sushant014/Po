import { PoApprovalStatus, DeliveryStatus, PrPriority, PrStatus } from '../types/erp';
import { toIsoDate } from './format';

export const DEMO_STORES = [
  { id: 'st-mum01', plantCode: 'ST-MUM01', name: 'Mumbai Andheri Supermart (Demo)', address: 'Link Road, Andheri West', city: 'Mumbai', state: 'Maharashtra', stateCode: '27', pinCode: '400053', gstin: '27AABCB1234F1Z5' },
  { id: 'st-pun01', plantCode: 'ST-PUN01', name: 'Pune Kothrud Hyperstore (Demo)', address: 'Paud Road, Kothrud', city: 'Pune', state: 'Maharashtra', stateCode: '27', pinCode: '411038', gstin: '27AABCB1234F1Z5' },
  { id: 'st-ahm01', plantCode: 'ST-AHM01', name: 'Ahmedabad SG Highway Mart (Demo)', address: 'SG Highway, Bodakdev', city: 'Ahmedabad', state: 'Gujarat', stateCode: '24', pinCode: '380054', gstin: '24AABCB1234F1Z1' },
  { id: 'st-blr01', plantCode: 'ST-BLR01', name: 'Bengaluru Whitefield Store (Demo)', address: 'ITPL Main Road, Whitefield', city: 'Bengaluru', state: 'Karnataka', stateCode: '29', pinCode: '560066', gstin: '29AABCB1234F1Z9' },
  { id: 'st-hyd01', plantCode: 'ST-HYD01', name: 'Hyderabad Madhapur Store (Demo)', address: 'Hitech City Rd, Madhapur', city: 'Hyderabad', state: 'Telangana', stateCode: '36', pinCode: '500081', gstin: '36AABCB1234F1Z3' },
];

export const DEMO_WAREHOUSES = [
  { id: 'dc-bwd01', plantCode: 'DC-BWD01', name: 'Bhiwandi Central Distribution Centre (Demo)', address: 'NH-3 Logistics Park, Bhiwandi', city: 'Thane', state: 'Maharashtra', stateCode: '27', pinCode: '421302', gstin: '27AABCB1234F1Z5' },
  { id: 'dc-blr02', plantCode: 'DC-BLR02', name: 'Nelamangala South DC (Demo)', address: 'Tumkur Road, Nelamangala', city: 'Bengaluru', state: 'Karnataka', stateCode: '29', pinCode: '562123', gstin: '29AABCB1234F1Z9' },
];

export const DEMO_CATEGORIES = [
  { id: 'cat-staples', code: 'STAPLES', name: 'Grocery & Staples' },
  { id: 'cat-beverages', code: 'BEVERAGES', name: 'Beverages & Dairy' },
  { id: 'cat-personal', code: 'PERSONAL_CARE', name: 'Personal Care' },
  { id: 'cat-home', code: 'HOME_CLEANING', name: 'Home & Cleaning' },
  { id: 'cat-apparel', code: 'APPAREL', name: 'Apparel & Basics' },
  { id: 'cat-snacks', code: 'PACKAGED_FOODS', name: 'Snacks & Packaged Foods' },
];

export const DEMO_VENDORS = [
  { id: 'vnd-1001', vendorCode: 'VND-1001', companyName: 'Deccan Agro Foods Pvt Ltd (Demo)', contactPerson: 'Manoj Patil', mobile: '9820110001', email: 'orders@deccanagro.demo', gstin: '27AAACD1111A1Z2', pan: 'AAACD1111A', address: 'Plot 14, Chakan MIDC', city: 'Pune', state: 'Maharashtra', stateCode: '27', pinCode: '410501', bankName: 'HDFC Bank', bankAccountNo: '002405009801', bankIfsc: 'HDFC0000240', paymentTerms: 'Net 15 Days', vendorCategory: 'Grocery & Staples' },
  { id: 'vnd-1002', vendorCode: 'VND-1002', companyName: 'Surya FMCG Distributors LLP (Demo)', contactPerson: 'Kiran Joshi', mobile: '9820110002', email: 'supply@suryafmcg.demo', gstin: '27AABCS2222B1Z8', pan: 'AABCS2222B', address: 'Unit 8, Andheri Industrial Estate', city: 'Mumbai', state: 'Maharashtra', stateCode: '27', pinCode: '400072', bankName: 'ICICI Bank', bankAccountNo: '001105009802', bankIfsc: 'ICIC0000011', paymentTerms: 'Net 30 Days', vendorCategory: 'Personal Care' },
  { id: 'vnd-1003', vendorCode: 'VND-1003', companyName: 'Narmada Beverages India Pvt Ltd (Demo)', contactPerson: 'Rohan Mehta', mobile: '9825110003', email: 'dispatch@narmadabev.demo', gstin: '24AAACN3333C1Z4', pan: 'AAACN3333C', address: 'GIDC Phase III, Naroda', city: 'Ahmedabad', state: 'Gujarat', stateCode: '24', pinCode: '382330', bankName: 'Axis Bank', bankAccountNo: '912020009803', bankIfsc: 'UTIB0000003', paymentTerms: 'Net 30 Days', vendorCategory: 'Beverages & Dairy' },
  { id: 'vnd-1004', vendorCode: 'VND-1004', companyName: 'Kaveri Hygiene Products Ltd (Demo)', contactPerson: 'Anitha Rao', mobile: '9845110004', email: 'b2b@kaverihygiene.demo', gstin: '29AAACK4444D1Z6', pan: 'AAACK4444D', address: 'Peenya Industrial Area', city: 'Bengaluru', state: 'Karnataka', stateCode: '29', pinCode: '560058', bankName: 'SBI', bankAccountNo: '301105009804', bankIfsc: 'SBIN0000813', paymentTerms: 'Net 45 Days', vendorCategory: 'Home & Cleaning' },
  { id: 'vnd-1005', vendorCode: 'VND-1005', companyName: 'Tirupur Cotton Mills Co (Demo)', contactPerson: 'Senthil Kumar', mobile: '9842110005', email: 'exports@tirupurcotton.demo', gstin: '33AAACT5555E1Z1', pan: 'AAACT5555E', address: 'Avinashi Road Textile Park', city: 'Coimbatore', state: 'Tamil Nadu', stateCode: '33', pinCode: '641014', bankName: 'Kotak Bank', bankAccountNo: '441105009805', bankIfsc: 'KKBK0000958', paymentTerms: 'Net 45 Days', vendorCategory: 'Apparel & Basics' },
  { id: 'vnd-1006', vendorCode: 'VND-1006', companyName: 'Vindhya Snacks & Bakery Ltd (Demo)', contactPerson: 'Alok Verma', mobile: '9826110006', email: 'sales@vindhyasnacks.demo', gstin: '23AAACV6666F1Z7', pan: 'AAACV6666F', address: 'Sanwer Road Food Park', city: 'Indore', state: 'Madhya Pradesh', stateCode: '23', pinCode: '452015', bankName: 'HDFC Bank', bankAccountNo: '002405009806', bankIfsc: 'HDFC0000036', paymentTerms: 'Net 30 Days', vendorCategory: 'Snacks & Packaged Foods' },
  { id: 'vnd-1007', vendorCode: 'VND-1007', companyName: 'Konkan Edible Oils Corp (Demo)', contactPerson: 'Deepak Sawant', mobile: '9820110007', email: 'trade@konkanoils.demo', gstin: '27AAACK7777G1Z3', pan: 'AAACK7777G', address: 'Wagle Estate Sector 4', city: 'Thane', state: 'Maharashtra', stateCode: '27', pinCode: '400604', bankName: 'ICICI Bank', bankAccountNo: '001105009807', bankIfsc: 'ICIC0000039', paymentTerms: 'Net 15 Days', vendorCategory: 'Grocery & Staples' },
  { id: 'vnd-1008', vendorCode: 'VND-1008', companyName: 'Ganga Dairy & Juices Ltd (Demo)', contactPerson: 'Harish Tiwari', mobile: '9849110008', email: 'orders@gangadairy.demo', gstin: '36AAACG8888H1Z9', pan: 'AAACG8888H', address: 'Jeedimetla IDA Phase II', city: 'Hyderabad', state: 'Telangana', stateCode: '36', pinCode: '500055', bankName: 'Axis Bank', bankAccountNo: '912020009808', bankIfsc: 'UTIB0000008', paymentTerms: 'Net 21 Days', vendorCategory: 'Beverages & Dairy' },
  { id: 'vnd-1009', vendorCode: 'VND-1009', companyName: 'Aravalli Home Essentials (Demo)', contactPerson: 'Nitin Bansal', mobile: '9829110009', email: 'care@aravallihome.demo', gstin: '08AAACA9999J1Z5', pan: 'AAACA9999J', address: 'Sitapura RIICO Industrial Area', city: 'Jaipur', state: 'Rajasthan', stateCode: '08', pinCode: '302022', bankName: 'SBI', bankAccountNo: '301105009809', bankIfsc: 'SBIN0000656', paymentTerms: 'Net 30 Days', vendorCategory: 'Home & Cleaning' },
  { id: 'vnd-1010', vendorCode: 'VND-1010', companyName: 'Sahyadri Organic Pulses Co (Demo)', contactPerson: 'Sneha Gokhale', mobile: '9822110010', email: 'desk@sahyadripulses.demo', gstin: '27AAACS1010K1Z1', pan: 'AAACS1010K', address: 'Satpur MIDC Block C', city: 'Nashik', state: 'Maharashtra', stateCode: '27', pinCode: '422007', bankName: 'HDFC Bank', bankAccountNo: '002405009810', bankIfsc: 'HDFC0000180', paymentTerms: 'Net 15 Days', vendorCategory: 'Grocery & Staples' },
];

// [sku, barcode, name, brand, catId, catName, hsn, uom, size, pattern, price, gst, moq, reorder]
export const DEMO_PRODUCT_TUPLES: Array<
  [string, string, string, string, string, string, string, string, string, string, number, number, number, number]
> = [
  ['SKU-1001', '8901001000011', 'Sharbati Chakki Atta 10kg', 'Annapurna Gold', 'cat-staples', 'Grocery & Staples', '1101', 'BAG', '10 KG', 'Standard', 345, 5, 20, 40],
  ['SKU-1002', '8901001000028', 'Basmati Rice Royal Long Grain 5kg', 'Deccan Heritage', 'cat-staples', 'Grocery & Staples', '1006', 'BAG', '5 KG', 'Pouch', 480, 5, 20, 35],
  ['SKU-1003', '8901001000035', 'Unpolished Toor Dal 1kg', 'Sahyadri Farms', 'cat-staples', 'Grocery & Staples', '0713', 'PKT', '1 KG', 'Standy', 142, 0, 50, 80],
  ['SKU-1004', '8901001000042', 'Moong Dal Yellow Split 1kg', 'Sahyadri Farms', 'cat-staples', 'Grocery & Staples', '0713', 'PKT', '1 KG', 'Standy', 118, 0, 50, 75],
  ['SKU-1005', '8901001000059', 'Cold Pressed Groundnut Oil 1L', 'Konkan Pure', 'cat-staples', 'Grocery & Staples', '1508', 'BTL', '1 LTR', 'PET', 185, 5, 24, 60],
  ['SKU-1006', '8901001000066', 'Refined Sunflower Oil 5L Jar', 'Konkan Pure', 'cat-staples', 'Grocery & Staples', '1512', 'JAR', '5 LTR', 'Jerrycan', 610, 5, 12, 25],
  ['SKU-1007', '8901001000073', 'Sulphur Free Crystal Sugar 5kg', 'Deccan Sweet', 'cat-staples', 'Grocery & Staples', '1701', 'BAG', '5 KG', 'PP Bag', 215, 5, 25, 50],
  ['SKU-1008', '8901001000080', 'Iodised Free Flow Salt 1kg', 'Samudra', 'cat-staples', 'Grocery & Staples', '2501', 'PKT', '1 KG', 'Pillow', 18, 0, 100, 150],
  ['SKU-1009', '8901001000097', 'Kachi Ghani Mustard Oil 1L', 'Konkan Pure', 'cat-staples', 'Grocery & Staples', '1514', 'BTL', '1 LTR', 'PET', 162, 5, 24, 48],
  ['SKU-1010', '8901001000103', 'Poha Thick Flakes 1kg', 'Annapurna Gold', 'cat-staples', 'Grocery & Staples', '1104', 'PKT', '1 KG', 'Pillow', 54, 5, 40, 60],

  ['SKU-2001', '8902001000014', 'Assam CTC Strong Tea 500g', 'Narmada Chai', 'cat-beverages', 'Beverages & Dairy', '0902', 'PKT', '500 G', 'Box', 195, 5, 24, 50],
  ['SKU-2002', '8902001000021', 'Instant Filter Coffee Blend 200g', 'Malnad Roast', 'cat-beverages', 'Beverages & Dairy', '2101', 'JAR', '200 G', 'Glass', 240, 18, 12, 30],
  ['SKU-2003', '8902001000038', 'UHT Toned Milk Tetra 1L', 'Ganga Fresh', 'cat-beverages', 'Beverages & Dairy', '0401', 'PCS', '1 LTR', 'Tetra', 58, 0, 48, 100],
  ['SKU-2004', '8902001000045', 'Pure Cow Ghee 1L Tin', 'Ganga Fresh', 'cat-beverages', 'Beverages & Dairy', '0405', 'TIN', '1 LTR', 'Metal', 560, 12, 12, 24],
  ['SKU-2005', '8902001000052', 'Alphonso Mango Nectar 1L', 'Narmada Juice', 'cat-beverages', 'Beverages & Dairy', '2009', 'PCS', '1 LTR', 'Tetra', 88, 12, 24, 60],
  ['SKU-2006', '8902001000069', 'Mixed Fruit Juice 1L', 'Narmada Juice', 'cat-beverages', 'Beverages & Dairy', '2009', 'PCS', '1 LTR', 'Tetra', 84, 12, 24, 60],
  ['SKU-2007', '8902001000076', 'Sparkling Lemon Soda 750ml', 'Narmada Fizz', 'cat-beverages', 'Beverages & Dairy', '2202', 'BTL', '750 ML', 'PET', 30, 28, 48, 96],
  ['SKU-2008', '8902001000083', 'Packaged Mineral Water 1L (Case 12)', 'Himalayan Mist', 'cat-beverages', 'Beverages & Dairy', '2201', 'CASE', '12x1L', 'Shrink', 135, 18, 20, 40],

  ['SKU-3001', '8903001000017', 'Herbal Bath Soap 125g (Pack of 4)', 'Surya Naturals', 'cat-personal', 'Personal Care', '3401', 'PKT', '4x125G', 'Banded', 112, 18, 24, 60],
  ['SKU-3002', '8903001000024', 'Anti-Dandruff Shampoo 650ml', 'Surya Silk', 'cat-personal', 'Personal Care', '3305', 'BTL', '650 ML', 'Pump', 295, 18, 12, 30],
  ['SKU-3003', '8903001000031', 'Clove Mint Toothpaste 200g', 'DantCare', 'cat-personal', 'Personal Care', '3306', 'PCS', '200 G', 'Tube', 82, 18, 36, 72],
  ['SKU-3004', '8903001000048', 'Soft Bristle Toothbrush (Pack of 4)', 'DantCare', 'cat-personal', 'Personal Care', '9603', 'PKT', '4 PCS', 'Blister', 65, 18, 24, 48],
  ['SKU-3005', '8903001000055', 'Coconut Hair Oil 500ml', 'Surya Naturals', 'cat-personal', 'Personal Care', '3305', 'BTL', '500 ML', 'FlipCap', 155, 18, 24, 50],
  ['SKU-3006', '8903001000062', 'Aloe Body Lotion 400ml', 'Surya Naturals', 'cat-personal', 'Personal Care', '3304', 'BTL', '400 ML', 'Pump', 185, 18, 18, 36],
  ['SKU-3007', '8903001000079', 'Gentle Handwash Refill 750ml', 'Surya Clean', 'cat-personal', 'Personal Care', '3401', 'PKT', '750 ML', 'Spout', 92, 18, 24, 60],
  ['SKU-3008', '8903001000086', 'Classic Men Deodorant 150ml', 'Verve', 'cat-personal', 'Personal Care', '3307', 'PCS', '150 ML', 'Aerosol', 145, 18, 24, 40],

  ['SKU-4001', '8904001000010', 'Top Load Liquid Detergent 2L', 'Kaveri Wash', 'cat-home', 'Home & Cleaning', '3402', 'BTL', '2 LTR', 'Handle', 265, 18, 16, 40],
  ['SKU-4002', '8904001000027', 'Detergent Washing Powder 4kg', 'Kaveri Wash', 'cat-home', 'Home & Cleaning', '3402', 'BAG', '4 KG', 'Pouch', 330, 18, 15, 30],
  ['SKU-4003', '8904001000034', 'Lemon Dishwash Gel 750ml', 'Kaveri Shine', 'cat-home', 'Home & Cleaning', '3402', 'BTL', '750 ML', 'PET', 110, 18, 24, 50],
  ['SKU-4004', '8904001000041', 'Pine Disinfectant Floor Cleaner 2L', 'Aravalli Fresh', 'cat-home', 'Home & Cleaning', '3808', 'BTL', '2 LTR', 'Can', 190, 18, 18, 36],
  ['SKU-4005', '8904001000058', 'Glass & Surface Cleaner Spray 500ml', 'Aravalli Fresh', 'cat-home', 'Home & Cleaning', '3402', 'BTL', '500 ML', 'Trigger', 78, 18, 24, 48],
  ['SKU-4006', '8904001000065', 'Toilet Cleaner Power Gel 1L', 'Kaveri Shine', 'cat-home', 'Home & Cleaning', '3808', 'BTL', '1 LTR', 'Angled', 124, 18, 24, 48],
  ['SKU-4007', '8904001000072', 'Steel Scrubber Pad (Pack of 6)', 'Aravalli Home', 'cat-home', 'Home & Cleaning', '7323', 'PKT', '6 PCS', 'Card', 55, 18, 30, 60],
  ['SKU-4008', '8904001000089', 'Biodegradable Garbage Bags Medium (30s)', 'Aravalli Eco', 'cat-home', 'Home & Cleaning', '3923', 'PKT', '19x21"', 'Roll', 72, 18, 30, 60],

  ['SKU-5001', '8905001000013', 'Men Pure Cotton Crew T-Shirt White L', 'Tirupur Basics', 'cat-apparel', 'Apparel & Basics', '6109', 'PCS', 'L', 'Solid', 199, 5, 25, 50],
  ['SKU-5002', '8905001000020', 'Men Pure Cotton Crew T-Shirt Navy M', 'Tirupur Basics', 'cat-apparel', 'Apparel & Basics', '6109', 'PCS', 'M', 'Solid', 199, 5, 25, 50],
  ['SKU-5003', '8905001000037', 'Men Checkered Cotton Polo XL', 'Tirupur Basics', 'cat-apparel', 'Apparel & Basics', '6105', 'PCS', 'XL', 'Checks', 320, 5, 20, 40],
  ['SKU-5004', '8905001000044', 'Women Cotton Kurta Floral M', 'Kaveri Loom', 'cat-apparel', 'Apparel & Basics', '6204', 'PCS', 'M', 'Floral', 420, 5, 15, 30],
  ['SKU-5005', '8905001000051', 'Unisex Ankle Cotton Socks (Pack of 3)', 'Tirupur Basics', 'cat-apparel', 'Apparel & Basics', '6115', 'PKT', 'Free', 'Stripes', 110, 5, 30, 60],
  ['SKU-5006', '8905001000068', 'Bath Towel 500 GSM Cotton Blue', 'Kaveri Loom', 'cat-apparel', 'Apparel & Basics', '6302', 'PCS', '70x140cm', 'Dobby', 245, 5, 20, 40],
  ['SKU-5007', '8905001000075', 'Double Bed Cotton Bedsheet Set', 'Kaveri Loom', 'cat-apparel', 'Apparel & Basics', '6302', 'SET', 'King', 'Geometric', 590, 5, 10, 20],
  ['SKU-5008', '8905001000082', 'Kids Printed Cotton Shorts Age 6-8', 'Tirupur Basics', 'cat-apparel', 'Apparel & Basics', '6104', 'PCS', '6-8Y', 'Printed', 145, 5, 20, 40],

  ['SKU-6001', '8906001000016', 'Digestive Whole Wheat Biscuits 400g', 'Vindhya Bakes', 'cat-snacks', 'Snacks & Packaged Foods', '1905', 'PKT', '400 G', 'Family', 68, 18, 36, 72],
  ['SKU-6002', '8906001000023', 'Masala Instant Noodles (Pack of 8)', 'Vindhya Quick', 'cat-snacks', 'Snacks & Packaged Foods', '1902', 'PKT', '560 G', 'Multi', 92, 12, 30, 60],
  ['SKU-6003', '8906001000030', 'Classic Salted Potato Chips 150g', 'Vindhya Crunch', 'cat-snacks', 'Snacks & Packaged Foods', '2005', 'PKT', '150 G', 'Nitrogen', 38, 12, 40, 80],
  ['SKU-6004', '8906001000047', 'Aloo Bhujia Namkeen 400g', 'Vindhya Crunch', 'cat-snacks', 'Snacks & Packaged Foods', '2106', 'PKT', '400 G', 'Pouch', 78, 12, 36, 72],
  ['SKU-6005', '8906001000054', 'Tomato Ketchup Squeezy Bottle 900g', 'Vindhya Sauces', 'cat-snacks', 'Snacks & Packaged Foods', '2103', 'BTL', '900 G', 'Squeeze', 98, 12, 24, 48],
  ['SKU-6006', '8906001000061', 'Mixed Fruit Jam Glass Jar 500g', 'Vindhya Bakes', 'cat-snacks', 'Snacks & Packaged Foods', '2007', 'JAR', '500 G', 'Glass', 115, 12, 24, 48],
  ['SKU-6007', '8906001000078', 'Rolled Oats Breakfast Pack 1kg', 'Annapurna Gold', 'cat-snacks', 'Snacks & Packaged Foods', '1104', 'PKT', '1 KG', 'ZipLock', 142, 0, 24, 48],
  ['SKU-6008', '8906001000085', 'Roasted Salted Peanuts 200g', 'Vindhya Crunch', 'cat-snacks', 'Snacks & Packaged Foods', '2008', 'PKT', '200 G', 'Standy', 45, 12, 36, 72],
];

export const DEMO_ERP_USERS = [
  { id: 'emp-001', employeeCode: 'EMP-001', fullName: 'Rajesh Sharma (Demo)', email: 'rajesh.sharma@bharatiretail.demo', mobile: '9820010001', role: 'SUPER_ADMIN' as const, assignedPlant: 'HQ-MUM' },
  { id: 'emp-002', employeeCode: 'EMP-002', fullName: 'Priya Nair (Demo)', email: 'priya.nair@bharatiretail.demo', mobile: '9820010002', role: 'PURCHASE_MANAGER' as const, assignedPlant: 'HQ-MUM' },
  { id: 'emp-003', employeeCode: 'EMP-003', fullName: 'Amit Kulkarni (Demo)', email: 'amit.kulkarni@bharatiretail.demo', mobile: '9820010003', role: 'PURCHASE_EXEC' as const, assignedPlant: 'DC-BWD01' },
  { id: 'emp-004', employeeCode: 'EMP-004', fullName: 'Suresh Iyer (Demo)', email: 'suresh.iyer@bharatiretail.demo', mobile: '9820010004', role: 'STORE_MANAGER' as const, assignedPlant: 'ST-MUM01' },
  { id: 'emp-005', employeeCode: 'EMP-005', fullName: 'Vikram Deshmukh (Demo)', email: 'vikram.deshmukh@bharatiretail.demo', mobile: '9820010005', role: 'WAREHOUSE_MANAGER' as const, assignedPlant: 'DC-BWD01' },
  { id: 'emp-006', employeeCode: 'EMP-006', fullName: 'Neha Agarwal (Demo)', email: 'neha.agarwal@bharatiretail.demo', mobile: '9820010006', role: 'ACCOUNTS' as const, assignedPlant: 'HQ-MUM' },
];

export const DEMO_PO_PLAN: Array<{
  approval: PoApprovalStatus;
  level: number;
  delivery: DeliveryStatus;
  deliveryOffset: number;
  poDaysAgo: number;
}> = [
  { approval: 'APPROVED', level: 3, delivery: 'FULLY_DELIVERED', deliveryOffset: -18, poDaysAgo: 42 },
  { approval: 'APPROVED', level: 3, delivery: 'FULLY_DELIVERED', deliveryOffset: -12, poDaysAgo: 35 },
  { approval: 'APPROVED', level: 3, delivery: 'FULLY_DELIVERED', deliveryOffset: -6, poDaysAgo: 26 },
  { approval: 'APPROVED', level: 3, delivery: 'PARTIALLY_DELIVERED', deliveryOffset: 2, poDaysAgo: 18 },
  { approval: 'APPROVED', level: 3, delivery: 'PARTIALLY_DELIVERED', deliveryOffset: 4, poDaysAgo: 16 },
  { approval: 'APPROVED', level: 3, delivery: 'OVERDUE', deliveryOffset: -5, poDaysAgo: 22 },
  { approval: 'APPROVED', level: 3, delivery: 'OVERDUE', deliveryOffset: -2, poDaysAgo: 19 },
  { approval: 'APPROVED', level: 3, delivery: 'SCHEDULED', deliveryOffset: 1, poDaysAgo: 12 },
  { approval: 'APPROVED', level: 3, delivery: 'SCHEDULED', deliveryOffset: 3, poDaysAgo: 11 },
  { approval: 'APPROVED', level: 3, delivery: 'SCHEDULED', deliveryOffset: 5, poDaysAgo: 10 },
  { approval: 'APPROVED', level: 3, delivery: 'DELAYED', deliveryOffset: 2, poDaysAgo: 14 },
  { approval: 'APPROVED', level: 3, delivery: 'NOT_YET_DISPATCHED', deliveryOffset: 8, poDaysAgo: 6 },
  { approval: 'PENDING_L1', level: 1, delivery: 'NOT_YET_DISPATCHED', deliveryOffset: 9, poDaysAgo: 4 },
  { approval: 'PENDING_L1', level: 1, delivery: 'NOT_YET_DISPATCHED', deliveryOffset: 10, poDaysAgo: 3 },
  { approval: 'PENDING_L1', level: 1, delivery: 'NOT_YET_DISPATCHED', deliveryOffset: 11, poDaysAgo: 2 },
  { approval: 'PENDING_L2', level: 2, delivery: 'NOT_YET_DISPATCHED', deliveryOffset: 7, poDaysAgo: 5 },
  { approval: 'PENDING_L2', level: 2, delivery: 'NOT_YET_DISPATCHED', deliveryOffset: 8, poDaysAgo: 4 },
  { approval: 'PENDING_FINAL', level: 3, delivery: 'NOT_YET_DISPATCHED', deliveryOffset: 6, poDaysAgo: 6 },
  { approval: 'PENDING_FINAL', level: 3, delivery: 'NOT_YET_DISPATCHED', deliveryOffset: 12, poDaysAgo: 3 },
  { approval: 'DRAFT', level: 0, delivery: 'NOT_YET_DISPATCHED', deliveryOffset: 14, poDaysAgo: 2 },
  { approval: 'DRAFT', level: 0, delivery: 'NOT_YET_DISPATCHED', deliveryOffset: 16, poDaysAgo: 1 },
  { approval: 'DRAFT', level: 0, delivery: 'NOT_YET_DISPATCHED', deliveryOffset: 18, poDaysAgo: 0 },
  { approval: 'MODIFICATION_REQUESTED', level: 0, delivery: 'NOT_YET_DISPATCHED', deliveryOffset: 11, poDaysAgo: 7 },
  { approval: 'REJECTED', level: 1, delivery: 'NOT_YET_DISPATCHED', deliveryOffset: 10, poDaysAgo: 15 },
  { approval: 'CANCELLED', level: 0, delivery: 'NOT_YET_DISPATCHED', deliveryOffset: 12, poDaysAgo: 17 },
];

export const DEMO_PR_SPECS: Array<{
  id: string;
  prNumber: string;
  storeIdx: number;
  department: string;
  priority: PrPriority;
  status: PrStatus;
  prodIdx: number;
  qty: number;
  reason: string;
}> = [
  { id: 'pr-2026-0001', prNumber: 'PR-2026-0001', storeIdx: 0, department: 'Grocery & Staples', priority: 'HIGH', status: 'CONVERTED_TO_PO', prodIdx: 0, qty: 120, reason: 'Monthly atta & rice replenishment for Andheri store (Demo)' },
  { id: 'pr-2026-0002', prNumber: 'PR-2026-0002', storeIdx: 1, department: 'Personal Care', priority: 'MEDIUM', status: 'MANAGER_APPROVED', prodIdx: 18, qty: 90, reason: 'Festive soap & shampoo shelf restock (Demo)' },
  { id: 'pr-2026-0003', prNumber: 'PR-2026-0003', storeIdx: 2, department: 'Beverages & Dairy', priority: 'URGENT', status: 'PENDING_MANAGER', prodIdx: 10, qty: 140, reason: 'High summer demand for tea and fruit juices (Demo)' },
  { id: 'pr-2026-0004', prNumber: 'PR-2026-0004', storeIdx: 3, department: 'Apparel & Basics', priority: 'LOW', status: 'PURCHASE_REVIEW', prodIdx: 34, qty: 75, reason: 'Cotton basics size-set fill for Whitefield store (Demo)' },
  { id: 'pr-2026-0005', prNumber: 'PR-2026-0005', storeIdx: 4, department: 'Home & Cleaning', priority: 'HIGH', status: 'DRAFT', prodIdx: 26, qty: 65, reason: 'Detergent and cleaner promotional bay stock (Demo)' },
];

export function makeDateFromOffset(offsetDays: number): string {
  return toIsoDate(offsetDays);
}
