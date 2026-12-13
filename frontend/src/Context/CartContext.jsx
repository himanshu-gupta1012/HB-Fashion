import { useCallback, useEffect, useRef, useState } from 'react';
import { CartContext } from './useCart';
import { useAuth } from './useAuth';
import {
    addCartItemWithResult,
    getCartStorageKey,
    loadCartForStorageKey,
    removeCartItem,
    syncCartItemsStock,
    updateCartItemQuantityWithResult,
    writeStoredCart
} from '../utils/cartHelpers';

const CartSessionProvider = ({ storageKey, children }) => {
    const [cartItems, setCartItems] = useState(() => loadCartForStorageKey(storageKey));
    const cartItemsRef = useRef(cartItems);

    useEffect(() => {
        cartItemsRef.current = cartItems;
        writeStoredCart(cartItems, undefined, storageKey);
    }, [cartItems, storageKey]);

    const addToCart = useCallback((product, quantityToAdd = 1) => {
        const result = addCartItemWithResult(cartItemsRef.current, product, quantityToAdd);
        if (result.items !== cartItemsRef.current) {
            cartItemsRef.current = result.items;
            setCartItems(result.items);
        }
        return result;
    }, []);

    const cartCount = cartItems.reduce(
        (total, item) => total + item.quantity,
        0
    );

    const updateQuantity = useCallback((id, action, selectedSize, liveStockById) => {
        const result = updateCartItemQuantityWithResult(
            cartItemsRef.current,
            id,
            action,
            selectedSize,
            liveStockById
        );
        if (result.items !== cartItemsRef.current) {
            cartItemsRef.current = result.items;
            setCartItems(result.items);
        }
        return result;
    }, []);

    const removeFromCart = useCallback((id, selectedSize) => {
        const nextItems = removeCartItem(cartItemsRef.current, id, selectedSize);
        cartItemsRef.current = nextItems;
        setCartItems(nextItems);
    }, []);

    const syncCartStock = useCallback((liveStockById) => {
        const nextItems = syncCartItemsStock(cartItemsRef.current, liveStockById);
        if (nextItems !== cartItemsRef.current) {
            cartItemsRef.current = nextItems;
            setCartItems(nextItems);
        }
    }, []);

    const clearCart = useCallback(() => {
        cartItemsRef.current = [];
        setCartItems([]);
    }, []);

    const totalPrice = cartItems.reduce(
        (total, item) => total + item.price * item.quantity,
        0
    );

    return (
        <CartContext.Provider
            value={{
                cartItems,
                addToCart,
                cartCount,
                updateQuantity,
                removeFromCart,
                syncCartStock,
                totalPrice,
                clearCart
            }}
        >
            {children}
        </CartContext.Provider>
    );
};

const CartProvider = ({ children }) => {
    const { user, isAuthenticated } = useAuth();
    const activeStorageKey = getCartStorageKey(isAuthenticated ? user : null);

    return (
        <CartSessionProvider key={activeStorageKey} storageKey={activeStorageKey}>
            {children}
        </CartSessionProvider>
    );
};

export default CartProvider;
