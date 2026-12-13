const SHOES_CATEGORIES = new Set(['Shoes', 'Sneakers', 'Running', 'Loafers', 'Boots', 'Formal']);
const JEANS_CATEGORIES = new Set(['Jeans']);
const APPAREL_CATEGORIES = new Set([
    "Men's Collection",
    "Women's Collection",
    'T-Shirts',
    'Combo',
    'Shirts',
    'Jackets',
    'Dresses',
    'Tops',
    'Kurtis',
    'Blazar',
    'Lehenga'
]);

const getSizesForCategory = (category) => {
    if (SHOES_CATEGORIES.has(category)) {
        return ['UK 6', 'UK 7', 'UK 8', 'UK 9', 'UK 10'];
    }
    if (JEANS_CATEGORIES.has(category)) {
        return ['28', '30', '32', '34', '36'];
    }
    if (APPAREL_CATEGORIES.has(category)) {
        return ['S', 'M', 'L', 'XL', 'XXL'];
    }
    return [];
};

const createProductSlug = (name, productId) => {
    const base = String(name)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
    return `${base}-${productId}`;
};

const buildSeedEntry = (collection, raw) => ({
    productId: raw.id,
    name: raw.name,
    slug: createProductSlug(raw.name, raw.id),
    category: raw.category,
    collection,
    price: raw.price,
    oldPrice: raw.oldPrice ?? null,
    discount: raw.discount ?? '',
    image: raw.image,
    description: raw.description ?? '',
    sizes: getSizesForCategory(raw.category),
    stock: 25,
    ratings: { average: 4.5, count: 12 },
    isActive: true
});

const HOME_SEED = [
    {
        id: 1,
        name: 'Classic Cotton T-Shirt',
        category: "Men's Collection",
        price: 799,
        oldPrice: 999,
        discount: '-20%',
        image: '/images/mentshirt1.png',
        description:
            'Crafted from breathable 100% combed cotton for all-day comfort. Features a clean crew neckline and relaxed everyday fit ideal for layering or solo wear.'
    },
    {
        id: 2,
        name: 'Elegant Summer Dress',
        category: "Women's Collection",
        price: 1499,
        oldPrice: 1999,
        discount: '-25%',
        image: '/images/dress.png',
        description:
            'Lightweight, airy silhouette designed for warm-weather elegance. Tailored with a flattering drape and soft finish for effortless day-to-evening styling.'
    },
    {
        id: 3,
        name: "Men's Classic Minimalist Watch",
        category: 'Accessories',
        price: 1299,
        oldPrice: 1499,
        discount: '-15%',
        image: '/images/homewatch.png',
        description:
            'Refined minimalist timepiece with a clean dial, durable metallic casing, and comfortable strap designed to complement both casual and formal outfits.'
    },
    {
        id: 4,
        name: 'Premium Brown & White Sneakers',
        category: 'Shoes',
        price: 1899,
        oldPrice: 2299,
        discount: '-17%',
        image: '/images/menshoes1.png',
        description:
            'Two-tone brown and white sneakers built with cushioned insoles and a grippy rubber outsole for everyday street style and lasting comfort.'
    }
];

const MEN_SEED = [
    {
        id: 101,
        name: 'Classic Cotton T-Shirt',
        category: 'T-Shirts',
        price: 799,
        oldPrice: 999,
        discount: '-20%',
        image: '/images/mentshirt1.png',
        description:
            'Soft-touch breathable cotton t-shirt with a classic regular fit and reinforced collar stitching for everyday durability.'
    },
    {
        id: 102,
        name: 'Shirt & White Jeans',
        category: 'Combo',
        price: 1299,
        oldPrice: 1499,
        discount: '-13%',
        image: '/images/mencombo1.png',
        description:
            'Coordinated smart-casual outfit pairing a crisp tailored shirt with versatile white denim jeans for effortless weekend or semi-formal styling.'
    },
    {
        id: 103,
        name: 'Casual Denim Jeans',
        category: 'Jeans',
        price: 1299,
        oldPrice: 1499,
        discount: '-13%',
        image: '/images/menjeans1.png',
        description:
            'Classic five-pocket casual denim crafted with slight stretch for ease of movement and a timeless everyday wash.'
    },
    {
        id: 104,
        name: 'Casual White Shirt',
        category: 'Shirts',
        price: 999,
        oldPrice: 1299,
        discount: '-23%',
        image: '/images/menshirt1.png',
        description:
            'Crisp white button-down shirt made from breathable woven cotton, offering a sharp yet relaxed look for work or outings.'
    },
    {
        id: 105,
        name: "Premium Men's Casual Jacket",
        category: 'Jackets',
        price: 1899,
        oldPrice: 2299,
        discount: '-17%',
        image: '/images/menjacket1.png',
        description:
            'Structured outer layer with clean pocket detailing and comfortable inner lining, perfect for transitional weather and street layering.'
    },
    {
        id: 106,
        name: 'Premium Brown & White Sneakers',
        category: 'Shoes',
        price: 1899,
        oldPrice: 2299,
        discount: '-17%',
        image: '/images/menshoes1.png',
        description:
            'Versatile brown and white low-top sneakers combining a cushioned footbed with durable everyday traction.'
    },
    {
        id: 107,
        name: 'Black Basic T-Shirt',
        category: 'T-Shirts',
        price: 699,
        oldPrice: 899,
        discount: '-22%',
        image: '/images/mentshirt2.png',
        description:
            'Essential jet-black cotton tee designed with a modern athletic silhouette and fade-resistant finish.'
    },
    {
        id: 108,
        name: 'Slim Fit Blue Jeans',
        category: 'Jeans',
        price: 1399,
        oldPrice: 1699,
        discount: '-18%',
        image: '/images/menjeans2.png',
        description:
            'Tailored slim-fit blue jeans engineered from stretch-cotton denim for a sharp profile and all-day comfort.'
    },
    {
        id: 109,
        name: 'Premium Formal Shirt',
        category: 'Shirts',
        price: 1199,
        oldPrice: 1499,
        discount: '-20%',
        image: '/images/menshirt2.png',
        description:
            'Fine-weave formal shirt featuring a crisp spread collar and smooth wrinkle-resistant finish for office and occasion wear.'
    },
    {
        id: 110,
        name: 'Winter Denim Jacket',
        category: 'Jackets',
        price: 2199,
        oldPrice: 2599,
        discount: '-15%',
        image: '/images/menjacket2.png',
        description:
            'Heavyweight winter denim jacket built for warmth and structure, featuring rugged seams and metallic button closures.'
    },
    {
        id: 111,
        name: 'Premium Blue & White High-Top Sneakers',
        category: 'Shoes',
        price: 2199,
        oldPrice: 2599,
        discount: '-15%',
        image: '/images/menshoes2.png',
        description:
            'Statement navy and white high-top sneakers featuring padded ankle support, perforated toe box, and cushioned sole.'
    },
    {
        id: 112,
        name: 'Brown Ribbed Polo T-Shirt & Beige Trouser Outfit',
        category: 'Combo',
        price: 2999,
        oldPrice: 3499,
        discount: '-14%',
        image: '/images/mencombo2.png',
        description:
            'Curated monochrome-inspired set pairing a textured brown ribbed knit polo with tailored beige pleated trousers.'
    }
];

const WOMEN_SEED = [
    {
        id: 201,
        name: 'Elegant Floral Dress',
        category: 'Dresses',
        price: 1499,
        oldPrice: 1999,
        discount: '-25%',
        image: '/images/dress1.png',
        description:
            'Graceful floral print dress featuring a soft flowing skirt and breathable fabric, ideal for brunch dates and daytime events.'
    },
    {
        id: 202,
        name: 'Casual White Top',
        category: 'Tops',
        price: 899,
        oldPrice: 1199,
        discount: '-25%',
        image: '/images/top1.png',
        description:
            'Minimalist white everyday top with clean tailoring and lightweight fabric that pairs effortlessly with denim or skirts.'
    },
    {
        id: 203,
        name: 'Classic Blue Jeans',
        category: 'Jeans',
        price: 1299,
        oldPrice: 1999,
        discount: '-35%',
        image: '/images/jeans1.png',
        description:
            'High-rise classic blue denim designed for a flattering fit, soft stretch comfort, and year-round versatility.'
    },
    {
        id: 204,
        name: 'Traditional Blue Kurti',
        category: 'Kurtis',
        price: 1099,
        oldPrice: 1599,
        discount: '-31%',
        image: '/images/kurti1.png',
        description:
            'Richly styled blue ethnic kurti crafted in breathable fabric with delicate detailing for festive and daily wear.'
    },
    {
        id: 205,
        name: 'Casual White Top',
        category: 'Tops',
        price: 799,
        oldPrice: 999,
        discount: '-20%',
        image: '/images/top2.png',
        description:
            'Relaxed-fit casual white top offering airy comfort and a crisp finish for effortless everyday dressing.'
    },
    {
        id: 206,
        name: 'Casual Pink Shoes',
        category: 'Shoes',
        price: 799,
        oldPrice: 999,
        discount: '-20%',
        image: '/images/shoes1.png',
        description:
            'Chic blush-pink floral sneakers with a cushioned platform sole and soft padded collar for comfortable all-day walking.'
    },
    {
        id: 207,
        name: 'Casual OffWhite Blazzer',
        category: 'Blazar',
        price: 1999,
        oldPrice: 2499,
        discount: '-20%',
        image: '/images/blazzer1.png',
        description:
            'Tailored off-white blazer featuring structured lapels and smooth lining to elevate office or smart-casual ensembles.'
    },
    {
        id: 208,
        name: 'Lavendar Floral Dress',
        category: 'Dresses',
        price: 1999,
        oldPrice: 2499,
        discount: '-20%',
        image: '/images/dress2.png',
        description:
            'Soft lavender floral dress with a feminine silhouette and lightweight drape made for garden parties and special outings.'
    },
    {
        id: 209,
        name: 'Casual Maroon Blazzer',
        category: 'Blazar',
        price: 2499,
        oldPrice: 2999,
        discount: '-17%',
        image: '/images/blazzer2.png',
        description:
            'Sophisticated maroon tailored blazer offering sharp structure, comfortable fit, and rich seasonal tone.'
    },
    {
        id: 210,
        name: 'Lavender Bridal Lehenga',
        category: 'Lehenga',
        price: 9999,
        oldPrice: 11999,
        discount: '-17%',
        image: '/images/lehenga1.png',
        description:
            'Ornate lavender bridal lehenga featuring intricate embroidery, flared volume, and coordinated dupatta for grand celebrations.'
    },
    {
        id: 211,
        name: 'Black Baggy Jeans',
        category: 'Jeans',
        price: 1199,
        oldPrice: 1999,
        discount: '-40%',
        image: '/images/jeans2.png',
        description:
            'Trend-forward black baggy jeans with a relaxed wide-leg cut and durable cotton-twill feel.'
    },
    {
        id: 212,
        name: 'Traditional Red Kurti',
        category: 'Kurtis',
        price: 1199,
        oldPrice: 2999,
        discount: '-60%',
        image: '/images/kurti2.png',
        description:
            'Vibrant traditional red kurti accented with classic ethnic motifs for comfortable festive and casual styling.'
    },
    {
        id: 213,
        name: 'Blush Pink Bridal Lehenga',
        category: 'Lehenga',
        price: 14999,
        oldPrice: 19999,
        discount: '-25%',
        image: '/images/lehenga2.png',
        description:
            'Exquisite blush-pink bridal lehenga adorned with shimmering handwork and rich craftsmanship for wedding occasions.'
    },
    {
        id: 214,
        name: 'Royal Butterfly Shoes',
        category: 'Shoes',
        price: 1499,
        oldPrice: 2999,
        discount: '-50%',
        image: '/images/shoes2.png',
        description:
            'Standout maroon-and-cream sneakers embellished with a metallic butterfly accent and supportive cushioned sole.'
    }
];

const ACCESSORIES_SEED = [
    {
        id: 301,
        name: 'Premium Brown Leather Wallet',
        category: 'Wallet',
        price: 799,
        oldPrice: 1199,
        discount: '33% OFF',
        image: '/images/wallet1.png',
        description:
            'Slim bifold brown leather wallet featuring multiple card slots, crisp stitching, and a spacious currency compartment.'
    },
    {
        id: 302,
        name: 'Premium Black Sunglasses',
        category: 'Sunglasses',
        price: 999,
        oldPrice: 1499,
        discount: '33% OFF',
        image: '/images/sunglasses1.png',
        description:
            'Classic matte-black sunglasses crafted with UV-protective tinted lenses and a lightweight everyday frame.'
    },
    {
        id: 303,
        name: 'Elegant Black Wrist Watch',
        category: 'Watch',
        price: 1499,
        oldPrice: 2499,
        discount: '40% OFF',
        image: '/images/watch1.png',
        description:
            'Sleek all-black analog watch designed with precision quartz movement and polished metallic detailing.'
    },
    {
        id: 304,
        name: 'Stylish Black Leather Belt',
        category: 'Belt',
        price: 699,
        oldPrice: 999,
        discount: '30% OFF',
        image: '/images/belt1.png',
        description:
            'Durable black leather belt finished with a brushed metal buckle suited for both formal trousers and denim.'
    },
    {
        id: 305,
        name: 'Off-white & Black Premium Handbag',
        category: 'Handbag',
        price: 1299,
        oldPrice: 1999,
        discount: '35% OFF',
        image: '/images/handbag1.png',
        description:
            'Structured two-tone handbag with reinforced top handles, zip closure, and organized interior pockets.'
    },
    {
        id: 306,
        name: 'Black Minimalist Bracelet',
        category: 'Bracelet',
        price: 499,
        oldPrice: 799,
        discount: '38% OFF',
        image: '/images/bracelet1.png',
        description:
            'Braided black minimalist wrist bracelet with a sleek magnetic clasp for effortless modern layering.'
    },
    {
        id: 307,
        name: 'Black Fashion Cap',
        category: 'Cap',
        price: 399,
        oldPrice: 699,
        discount: '43% OFF',
        image: '/images/cap1.png',
        description:
            'Structured black twill cap with a curved brim and adjustable rear strap for comfortable sun protection.'
    },
    {
        id: 308,
        name: 'Black Shoulder Bag',
        category: 'Bag',
        price: 1599,
        oldPrice: 2499,
        discount: '36% OFF',
        image: '/images/shoulder-bag1.png',
        description:
            'Sleek black shoulder bag crafted for daily essentials with smooth faux-leather texture and comfortable strap.'
    },
    {
        id: 309,
        name: 'Premium Black Leather Wallet',
        category: 'Wallet',
        price: 999,
        oldPrice: 1199,
        discount: '16% OFF',
        image: '/images/wallet2.png',
        description:
            'Refined black textured leather wallet offering durable pocket-friendly organization and timeless appeal.'
    },
    {
        id: 310,
        name: 'Premium Brown Sunglasses',
        category: 'Sunglasses',
        price: 799,
        oldPrice: 1199,
        discount: '33% OFF',
        image: '/images/sunglasses2.png',
        description:
            'Warm brown-framed sunglasses with glare-reducing lenses designed for bright outdoor comfort and style.'
    },
    {
        id: 311,
        name: "Classic Blue Dial Men's Watch",
        category: 'Watch',
        price: 1799,
        oldPrice: 2799,
        discount: '35% OFF',
        image: '/images/watch2.png',
        description:
            'Deep blue dial chronograph-inspired timepiece paired with a sturdy stainless-steel link bracelet.'
    },
    {
        id: 312,
        name: 'Stylish Brown Leather Belt',
        category: 'Belt',
        price: 799,
        oldPrice: 999,
        discount: '20% OFF',
        image: '/images/belt2.png',
        description:
            'Classic cognac-brown leather belt featuring a polished silver-tone buckle and clean edge finishing.'
    },
    {
        id: 313,
        name: 'Off-white & Green Premium Handbag',
        category: 'Handbag',
        price: 1499,
        oldPrice: 2299,
        discount: '34% OFF',
        image: '/images/handbag2.png',
        description:
            'Elegant off-white and forest-green handbag built with spacious compartments and refined gold-tone hardware.'
    },
    {
        id: 314,
        name: 'Silver Minimalist Bracelet',
        category: 'Bracelet',
        price: 599,
        oldPrice: 999,
        discount: '40% OFF',
        image: '/images/bracelet2.png',
        description:
            'Polished silver-tone minimalist cuff bracelet designed to add subtle shine to everyday or evening looks.'
    },
    {
        id: 315,
        name: 'Blue Fashion Cap',
        category: 'Cap',
        price: 299,
        oldPrice: 599,
        discount: '50% OFF',
        image: '/images/cap2.png',
        description:
            'Breathable navy-blue cotton cap featuring a clean six-panel crown and adjustable back closure.'
    },
    {
        id: 316,
        name: 'Green Shoulder Bag',
        category: 'Bag',
        price: 1199,
        oldPrice: 2399,
        discount: '50% OFF',
        image: '/images/shoulder-bag2.png',
        description:
            'Compact emerald-green shoulder bag with secure top zip closure and versatile strap length.'
    }
];

const SHOES_SEED = [
    {
        id: 401,
        name: 'Classic Black & White Sneakers',
        category: 'Sneakers',
        price: 1999,
        oldPrice: 2599,
        discount: '-23%',
        image: '/images/shoes.png',
        description:
            'Iconic monochrome black-and-white low-top sneakers crafted with smooth leather overlays and a cushioned cupsole.'
    },
    {
        id: 402,
        name: 'Urban Mesh Running Shoes',
        category: 'Running',
        price: 2199,
        oldPrice: 2799,
        discount: '-21%',
        image: '/images/runningshoes1.png',
        description:
            'Lightweight breathable mesh running shoes engineered with responsive EVA foam cushioning for daily training and walks.'
    },
    {
        id: 403,
        name: 'Tan Suede Penny Loafers',
        category: 'Loafers',
        price: 1799,
        oldPrice: 2299,
        discount: '-22%',
        image: '/images/loafers1.png',
        description:
            'Hand-finished tan suede penny loafers featuring classic moccasin stitching and a flexible low-profile sole.'
    },
    {
        id: 404,
        name: 'Dark Brown Leather Chelsea Boots',
        category: 'Boots',
        price: 2899,
        oldPrice: 3599,
        discount: '-19%',
        image: '/images/boots1.png',
        description:
            'Rich full-grain brown leather Chelsea boots with elasticated side gussets, pull tabs, and a sturdy lugged outsole.'
    },
    {
        id: 405,
        name: 'Cognac Leather Oxford Shoes',
        category: 'Formal',
        price: 2499,
        oldPrice: 3199,
        discount: '-22%',
        image: '/images/formal1.png',
        description:
            'Polished cognac-brown closed-lacing Oxford dress shoes tailored for weddings, business meetings, and formal occasions.'
    },
    {
        id: 406,
        name: 'Blue & White High-Top Sneakers',
        category: 'Sneakers',
        price: 2199,
        oldPrice: 2599,
        discount: '-15%',
        image: '/images/menshoes2.png',
        description:
            'Retro-inspired navy, sky-blue, and cream high-top leather sneakers offering ankle support and everyday street appeal.'
    },
    {
        id: 407,
        name: 'Navy Cushioned Sport Runners',
        category: 'Running',
        price: 2299,
        oldPrice: 2999,
        discount: '-23%',
        image: '/images/runningshoes2.png',
        description:
            'Breathable navy-and-grey performance runners with shock-absorbing midsoles and high-traction rubber outsoles.'
    },
    {
        id: 408,
        name: 'Casual Floral Pink Sneakers',
        category: 'Sneakers',
        price: 1199,
        oldPrice: 1599,
        discount: '-25%',
        image: '/images/shoes1.png',
        description:
            'Playful blush-pink and white casual sneakers accented with delicate floral artwork and a soft platform sole.'
    },
    {
        id: 409,
        name: 'Polished Black Leather Loafers',
        category: 'Loafers',
        price: 1999,
        oldPrice: 2499,
        discount: '-20%',
        image: '/images/loafers2.png',
        description:
            'Refined black leather slip-on dress loafers detailed with a minimalist silver bit and cushioned leather footbed.'
    },
    {
        id: 410,
        name: 'Black Lace-Up Leather Boots',
        category: 'Boots',
        price: 2999,
        oldPrice: 3799,
        discount: '-21%',
        image: '/images/boots2.png',
        description:
            'Rugged jet-black cap-toe leather lace-up boots built on a thick commando lug sole for durability and bold style.'
    },
    {
        id: 411,
        name: 'Sleek Black Derby Formal Shoes',
        category: 'Formal',
        price: 2399,
        oldPrice: 2999,
        discount: '-20%',
        image: '/images/formal2.png',
        description:
            'Timeless black open-lacing Derby formal shoes crafted from supple leather with a comfortable stacked heel.'
    },
    {
        id: 412,
        name: 'Royal Butterfly Platform Sneakers',
        category: 'Sneakers',
        price: 1499,
        oldPrice: 2999,
        discount: '-50%',
        image: '/images/shoes2.png',
        description:
            'Elevated cream-and-burgundy platform sneakers finished with a signature golden butterfly emblem and gold eyelets.'
    }
];

export const SEED_PRODUCTS = [
    ...HOME_SEED.map((item) => buildSeedEntry('home', item)),
    ...MEN_SEED.map((item) => buildSeedEntry('men', item)),
    ...WOMEN_SEED.map((item) => buildSeedEntry('women', item)),
    ...ACCESSORIES_SEED.map((item) => buildSeedEntry('accessories', item)),
    ...SHOES_SEED.map((item) => buildSeedEntry('shoes', item))
];
