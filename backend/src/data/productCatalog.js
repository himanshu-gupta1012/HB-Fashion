/**
 * Authoritative server-side product catalog mirroring frontend/src/data/products.js.
 * Used during Phase 1 OMS so the backend never trusts prices or totals sent by clients.
 */
export const PRODUCT_CATALOG = [
    // Home products
    { id: 1, name: 'Classic Cotton T-Shirt', category: "Men's Collection", price: 799, image: '/images/mentshirt1.png' },
    { id: 2, name: 'Elegant Summer Dress', category: "Women's Collection", price: 1499, image: '/images/dress.png' },
    { id: 3, name: "Men's Classic Minimalist Watch", category: 'Accessories', price: 1299, image: '/images/homewatch.png' },
    { id: 4, name: 'Premium Brown & White Sneakers', category: 'Shoes', price: 1899, image: '/images/menshoes1.png' },

    // Men products
    { id: 101, name: 'Classic Cotton T-Shirt', category: 'T-Shirts', price: 799, image: '/images/mentshirt1.png' },
    { id: 102, name: 'Shirt & White Jeans', category: 'Combo', price: 1299, image: '/images/mencombo1.png' },
    { id: 103, name: 'Casual Denim Jeans', category: 'Jeans', price: 1299, image: '/images/menjeans1.png' },
    { id: 104, name: 'Casual White Shirt', category: 'Shirts', price: 999, image: '/images/menshirt1.png' },
    { id: 105, name: "Premium Men's Casual Jacket", category: 'Jackets', price: 1899, image: '/images/menjacket1.png' },
    { id: 106, name: 'Premium Brown & White Sneakers', category: 'Shoes', price: 1899, image: '/images/menshoes1.png' },
    { id: 107, name: 'Black Basic T-Shirt', category: 'T-Shirts', price: 699, image: '/images/mentshirt2.png' },
    { id: 108, name: 'Slim Fit Blue Jeans', category: 'Jeans', price: 1399, image: '/images/menjeans2.png' },
    { id: 109, name: 'Premium Formal Shirt', category: 'Shirts', price: 1199, image: '/images/menshirt2.png' },
    { id: 110, name: 'Winter Denim Jacket', category: 'Jackets', price: 2199, image: '/images/menjacket2.png' },
    { id: 111, name: 'Premium Blue & White High-Top Sneakers', category: 'Shoes', price: 2199, image: '/images/menshoes2.png' },
    { id: 112, name: 'Brown Ribbed Polo T-Shirt & Beige Trouser Outfit', category: 'Combo', price: 2999, image: '/images/mencombo2.png' },

    // Women products
    { id: 201, name: 'Elegant Floral Dress', category: 'Dresses', price: 1499, image: '/images/dress1.png' },
    { id: 202, name: 'Casual White Top', category: 'Tops', price: 899, image: '/images/top1.png' },
    { id: 203, name: 'Classic Blue Jeans', category: 'Jeans', price: 1299, image: '/images/jeans1.png' },
    { id: 204, name: 'Traditional Blue Kurti', category: 'Kurtis', price: 1099, image: '/images/kurti1.png' },
    { id: 205, name: 'Casual White Top', category: 'Tops', price: 799, image: '/images/top2.png' },
    { id: 206, name: 'Casual Pink Shoes', category: 'Shoes', price: 799, image: '/images/shoes1.png' },
    { id: 207, name: 'Casual OffWhite Blazzer', category: 'Blazar', price: 1999, image: '/images/blazzer1.png' },
    { id: 208, name: 'Lavendar Floral Dress', category: 'Dresses', price: 1999, image: '/images/dress2.png' },
    { id: 209, name: 'Casual Maroon Blazzer', category: 'Blazar', price: 2499, image: '/images/blazzer2.png' },
    { id: 210, name: 'Lavender Bridal Lehenga', category: 'Lehenga', price: 9999, image: '/images/lehenga1.png' },
    { id: 211, name: 'Black Baggy Jeans', category: 'Jeans', price: 1199, image: '/images/jeans2.png' },
    { id: 212, name: 'Traditional Red Kurti', category: 'Kurtis', price: 1199, image: '/images/kurti2.png' },
    { id: 213, name: 'Blush Pink Bridal Lehenga', category: 'Lehenga', price: 14999, image: '/images/lehenga2.png' },
    { id: 214, name: 'Royal Butterfly Shoes', category: 'Shoes', price: 1499, image: '/images/shoes2.png' },

    // Accessories products
    { id: 301, name: 'Premium Brown Leather Wallet', category: 'Wallet', price: 799, image: '/images/wallet1.png' },
    { id: 302, name: 'Premium Black Sunglasses', category: 'Sunglasses', price: 999, image: '/images/sunglasses1.png' },
    { id: 303, name: 'Elegant Black Wrist Watch', category: 'Watch', price: 1499, image: '/images/watch1.png' },
    { id: 304, name: 'Stylish Black Leather Belt', category: 'Belt', price: 699, image: '/images/belt1.png' },
    { id: 305, name: 'Off-white & Black Premium Handbag', category: 'Handbag', price: 1299, image: '/images/handbag1.png' },
    { id: 306, name: 'Black Minimalist Bracelet', category: 'Bracelet', price: 499, image: '/images/bracelet1.png' },
    { id: 307, name: 'Black Fashion Cap', category: 'Cap', price: 399, image: '/images/cap1.png' },
    { id: 308, name: 'Black Shoulder Bag', category: 'Bag', price: 1599, image: '/images/shoulder-bag1.png' },
    { id: 309, name: 'Premium Black Leather Wallet', category: 'Wallet', price: 999, image: '/images/wallet2.png' },
    { id: 310, name: 'Premium Brown Sunglasses', category: 'Sunglasses', price: 799, image: '/images/sunglasses2.png' },
    { id: 311, name: "Classic Blue Dial Men's Watch", category: 'Watch', price: 1799, image: '/images/watch2.png' },
    { id: 312, name: 'Stylish Brown Leather Belt', category: 'Belt', price: 799, image: '/images/belt2.png' },
    { id: 313, name: 'Off-white & Green Premium Handbag', category: 'Handbag', price: 1499, image: '/images/handbag2.png' },
    { id: 314, name: 'Silver Minimalist Bracelet', category: 'Bracelet', price: 599, image: '/images/bracelet2.png' },
    { id: 315, name: 'Blue Fashion Cap', category: 'Cap', price: 299, image: '/images/cap2.png' },
    { id: 316, name: 'Green Shoulder Bag', category: 'Bag', price: 1199, image: '/images/shoulder-bag2.png' },

    // Shoes products
    { id: 401, name: 'Classic Black & White Sneakers', category: 'Sneakers', price: 1999, image: '/images/shoes.png' },
    { id: 402, name: 'Urban Mesh Running Shoes', category: 'Running', price: 2199, image: '/images/runningshoes1.png' },
    { id: 403, name: 'Tan Suede Penny Loafers', category: 'Loafers', price: 1799, image: '/images/loafers1.png' },
    { id: 404, name: 'Dark Brown Leather Chelsea Boots', category: 'Boots', price: 2899, image: '/images/boots1.png' },
    { id: 405, name: 'Cognac Leather Oxford Shoes', category: 'Formal', price: 2499, image: '/images/formal1.png' },
    { id: 406, name: 'Blue & White High-Top Sneakers', category: 'Sneakers', price: 2199, image: '/images/menshoes2.png' },
    { id: 407, name: 'Navy Cushioned Sport Runners', category: 'Running', price: 2299, image: '/images/runningshoes2.png' },
    { id: 408, name: 'Casual Floral Pink Sneakers', category: 'Sneakers', price: 1199, image: '/images/shoes1.png' },
    { id: 409, name: 'Polished Black Leather Loafers', category: 'Loafers', price: 1999, image: '/images/loafers2.png' },
    { id: 410, name: 'Black Lace-Up Leather Boots', category: 'Boots', price: 2999, image: '/images/boots2.png' },
    { id: 411, name: 'Sleek Black Derby Formal Shoes', category: 'Formal', price: 2399, image: '/images/formal2.png' },
    { id: 412, name: 'Royal Butterfly Platform Sneakers', category: 'Sneakers', price: 1499, image: '/images/shoes2.png' }
];

const PRODUCT_BY_ID = new Map(
    PRODUCT_CATALOG.map((product) => [product.id, product])
);

export const getProductById = (productId) => {
    const numericId = Number(productId);
    if (!Number.isInteger(numericId) || numericId <= 0) {
        return null;
    }

    return PRODUCT_BY_ID.get(numericId) || null;
};
