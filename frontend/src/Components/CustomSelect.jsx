import { useEffect, useId, useRef, useState } from 'react';
import { FiCheck, FiChevronDown } from 'react-icons/fi';
import { findTypeaheadMatchIndex, getNextOptionIndex } from '../utils/selectHelpers';
import './CustomSelect.css';

const CustomSelect = ({
    id,
    name,
    ariaLabel,
    options = [],
    value = '',
    placeholder = 'Select an option',
    onChange,
    disabled = false
}) => {
    const generatedId = useId();
    const controlId = id || generatedId;
    const listboxId = `${controlId}-listbox`;

    const [isOpen, setIsOpen] = useState(false);
    const [activeIndex, setActiveIndex] = useState(-1);

    const containerRef = useRef(null);
    const triggerRef = useRef(null);
    const optionRefs = useRef([]);
    const typeaheadBufferRef = useRef('');
    const typeaheadTimerRef = useRef(null);

    const menuOpen = isOpen && !disabled;

    useEffect(() => {
        if (!menuOpen) return undefined;

        const handleOutsidePointerDown = (event) => {
            if (containerRef.current && !containerRef.current.contains(event.target)) {
                setIsOpen(false);
            }
        };

        document.addEventListener('mousedown', handleOutsidePointerDown);
        document.addEventListener('touchstart', handleOutsidePointerDown);

        return () => {
            document.removeEventListener('mousedown', handleOutsidePointerDown);
            document.removeEventListener('touchstart', handleOutsidePointerDown);
        };
    }, [menuOpen]);

    useEffect(() => {
        return () => {
            if (typeaheadTimerRef.current) {
                clearTimeout(typeaheadTimerRef.current);
            }
        };
    }, []);

    useEffect(() => {
        if (!menuOpen || activeIndex < 0) return;
        const activeElement = optionRefs.current[activeIndex];
        if (activeElement && typeof activeElement.scrollIntoView === 'function') {
            activeElement.scrollIntoView({ block: 'nearest' });
        }
    }, [menuOpen, activeIndex]);

    const openMenu = (preferredIndex) => {
        if (disabled || options.length === 0) return;
        const selectedIndex = options.indexOf(value);
        const initialIndex =
            typeof preferredIndex === 'number' && preferredIndex >= 0
                ? preferredIndex
                : selectedIndex >= 0
                  ? selectedIndex
                  : 0;

        setActiveIndex(initialIndex);
        setIsOpen(true);
    };

    const closeMenu = ({ restoreFocus = false } = {}) => {
        setIsOpen(false);
        if (restoreFocus && triggerRef.current) {
            triggerRef.current.focus();
        }
    };

    const selectOption = (optionValue) => {
        if (disabled) return;
        if (typeof onChange === 'function') {
            onChange({
                target: {
                    name,
                    value: optionValue
                }
            });
        }
        closeMenu({ restoreFocus: true });
    };

    const handleToggleClick = () => {
        if (disabled) return;
        if (menuOpen) {
            closeMenu();
        } else {
            openMenu();
        }
    };

    const handleTypeahead = (char) => {
        if (typeaheadTimerRef.current) {
            clearTimeout(typeaheadTimerRef.current);
        }

        typeaheadBufferRef.current += char.toLowerCase();
        typeaheadTimerRef.current = setTimeout(() => {
            typeaheadBufferRef.current = '';
        }, 550);

        const startIndex = menuOpen && activeIndex >= 0 ? activeIndex : 0;
        const matchIndex = findTypeaheadMatchIndex(
            options,
            typeaheadBufferRef.current,
            startIndex
        );

        if (matchIndex >= 0) {
            if (!menuOpen) {
                openMenu(matchIndex);
            } else {
                setActiveIndex(matchIndex);
            }
        }
    };

    const handleKeyDown = (event) => {
        if (disabled) return;

        switch (event.key) {
            case 'ArrowDown': {
                event.preventDefault();
                if (!menuOpen) {
                    const selectedIdx = options.indexOf(value);
                    openMenu(selectedIdx >= 0 ? selectedIdx : 0);
                } else {
                    setActiveIndex((prev) => getNextOptionIndex(prev, 'down', options.length));
                }
                break;
            }
            case 'ArrowUp': {
                event.preventDefault();
                if (!menuOpen) {
                    const selectedIdx = options.indexOf(value);
                    openMenu(selectedIdx >= 0 ? selectedIdx : options.length - 1);
                } else {
                    setActiveIndex((prev) => getNextOptionIndex(prev, 'up', options.length));
                }
                break;
            }
            case 'Home': {
                if (menuOpen) {
                    event.preventDefault();
                    setActiveIndex(getNextOptionIndex(activeIndex, 'first', options.length));
                }
                break;
            }
            case 'End': {
                if (menuOpen) {
                    event.preventDefault();
                    setActiveIndex(getNextOptionIndex(activeIndex, 'last', options.length));
                }
                break;
            }
            case 'Enter':
            case ' ': {
                event.preventDefault();
                if (!menuOpen) {
                    openMenu();
                } else if (activeIndex >= 0 && activeIndex < options.length) {
                    selectOption(options[activeIndex]);
                } else {
                    closeMenu({ restoreFocus: true });
                }
                break;
            }
            case 'Escape': {
                if (menuOpen) {
                    event.preventDefault();
                    closeMenu({ restoreFocus: true });
                }
                break;
            }
            case 'Tab': {
                if (menuOpen) {
                    setIsOpen(false);
                }
                break;
            }
            default: {
                if (
                    event.key.length === 1 &&
                    !event.ctrlKey &&
                    !event.metaKey &&
                    !event.altKey
                ) {
                    handleTypeahead(event.key);
                }
                break;
            }
        }
    };

    const activeOptionId =
        menuOpen && activeIndex >= 0 ? `${controlId}-option-${activeIndex}` : undefined;

    return (
        <div
            className={`custom-select${menuOpen ? ' is-open' : ''}${disabled ? ' is-disabled' : ''}`}
            ref={containerRef}
        >
            <button
                ref={triggerRef}
                id={controlId}
                type="button"
                role="combobox"
                className="custom-select-trigger"
                aria-label={ariaLabel}
                aria-haspopup="listbox"
                aria-expanded={menuOpen}
                aria-controls={listboxId}
                aria-activedescendant={activeOptionId}
                disabled={disabled}
                onClick={handleToggleClick}
                onKeyDown={handleKeyDown}
            >
                <span className={`custom-select-value${value ? '' : ' is-placeholder'}`}>
                    {value || placeholder}
                </span>
                <FiChevronDown className="custom-select-arrow" aria-hidden="true" />
            </button>

            {menuOpen && (
                <ul
                    id={listboxId}
                    role="listbox"
                    aria-label={ariaLabel}
                    className="custom-select-menu"
                    tabIndex={-1}
                >
                    {options.map((option, index) => {
                        const isSelected = option === value;
                        const isActive = index === activeIndex;

                        return (
                            <li
                                key={option}
                                id={`${controlId}-option-${index}`}
                                ref={(el) => {
                                    optionRefs.current[index] = el;
                                }}
                                role="option"
                                aria-selected={isSelected}
                                className={`custom-select-option${isSelected ? ' is-selected' : ''}${isActive ? ' is-active' : ''}`}
                                onMouseEnter={() => setActiveIndex(index)}
                                onMouseDown={(event) => event.preventDefault()}
                                onClick={() => selectOption(option)}
                            >
                                <span className="custom-select-option-label">{option}</span>
                                {isSelected && (
                                    <FiCheck className="custom-select-check" aria-hidden="true" />
                                )}
                            </li>
                        );
                    })}
                </ul>
            )}
        </div>
    );
};

export default CustomSelect;
