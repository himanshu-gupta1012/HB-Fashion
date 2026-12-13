const SHOES_CATEGORIES = ['Shoes', 'Sneakers', 'Running', 'Loafers', 'Boots', 'Formal'];
const JEANS_CATEGORIES = ['Jeans'];
const APPAREL_CATEGORIES = [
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
];

export const getAvailableSizes = (category) => {
    if (SHOES_CATEGORIES.includes(category)) {
        return ['UK 6', 'UK 7', 'UK 8', 'UK 9', 'UK 10'];
    }
    if (JEANS_CATEGORIES.includes(category)) {
        return ['28', '30', '32', '34', '36'];
    }
    if (APPAREL_CATEGORIES.includes(category)) {
        return ['S', 'M', 'L', 'XL', 'XXL'];
    }
    return [];
};

export const getCategoryRoute = (category) => {
    if (SHOES_CATEGORIES.includes(category)) {
        return '/shoes';
    }
    if (
        ['Wallet', 'Sunglasses', 'Watch', 'Belt', 'Handbag', 'Bracelet', 'Cap', 'Bag', 'Accessories'].includes(
            category
        )
    ) {
        return '/accessories';
    }
    if (['Dresses', 'Tops', 'Kurtis', 'Blazar', 'Lehenga', "Women's Collection"].includes(category)) {
        return '/women';
    }
    if (['T-Shirts', 'Combo', 'Shirts', 'Jackets', 'Jeans', "Men's Collection"].includes(category)) {
        return '/men';
    }
    return '/';
};
