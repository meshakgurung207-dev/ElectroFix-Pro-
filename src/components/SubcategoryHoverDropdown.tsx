import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { Category } from '../types';
import {
  CategoryChildrenMap,
  CategoryMap,
  getCategoryPath,
  getSubCategoryPathString,
} from '../utils/categories';

interface SubcategoryHoverDropdownProps {
  rootCategoryId: string;
  value: string;
  categoryMap: CategoryMap;
  childrenMap: CategoryChildrenMap;
  onChange: (subCategoryId: string) => void;
}

const COL_WIDTH = 224;
const MENU_MAX_HEIGHT = 280;

export const SubcategoryHoverDropdown: React.FC<SubcategoryHoverDropdownProps> = ({
  rootCategoryId,
  value,
  categoryMap,
  childrenMap,
  onChange,
}) => {
  const [open, setOpen] = useState(false);
  const [hoverTrail, setHoverTrail] = useState<string[]>([]);
  const [mobileExpanded, setMobileExpanded] = useState<Record<string, boolean>>({});
  const [isMobile, setIsMobile] = useState(
    typeof window !== 'undefined' ? window.innerWidth < 640 : false
  );
  const [anchorRect, setAnchorRect] = useState<DOMRect | null>(null);

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const topLevelSubs = useMemo(
    () => (rootCategoryId ? childrenMap[rootCategoryId] || [] : []),
    [rootCategoryId, childrenMap]
  );

  const isDisabled = topLevelSubs.length === 0;

  const selectedLabel = useMemo(() => {
    if (!value || !categoryMap[value]) return '';
    return getSubCategoryPathString(value, categoryMap);
  }, [value, categoryMap]);

  const selectedAncestorIds = useMemo(() => {
    if (!value || !categoryMap[value]) return new Set<string>();
    const path = getCategoryPath(value, categoryMap);
    return new Set(path.map((c) => c.id));
  }, [value, categoryMap]);

  // Close when parent category changes
  useEffect(() => {
    setOpen(false);
    setHoverTrail([]);
  }, [rootCategoryId]);

  const updatePosition = useCallback(() => {
    if (!triggerRef.current) return;
    setAnchorRect(triggerRef.current.getBoundingClientRect());
    setIsMobile(window.innerWidth < 640);
  }, []);

  const openMenu = () => {
    if (isDisabled) return;
    // Initialize trail/expanded state to show the currently selected subcategory path
    if (value && categoryMap[value]) {
      const path = getCategoryPath(value, categoryMap).map((c) => c.id);
      const startIdx = path.indexOf(rootCategoryId);
      const subTrail = startIdx >= 0 ? path.slice(startIdx + 1) : path;
      // Show columns up through the parent chain of the selected item
      setHoverTrail(subTrail);
      const nextExpanded: Record<string, boolean> = {};
      for (const id of subTrail.slice(0, -1)) {
        nextExpanded[id] = true;
      }
      setMobileExpanded(nextExpanded);
    } else {
      setHoverTrail([]);
      setMobileExpanded({});
    }
    updatePosition();
    setOpen(true);
  };

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
    const handleScrollOrResize = () => updatePosition();
    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);
    return () => {
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
    };
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  // Build cascading columns based on hoverTrail
  const columns = useMemo(() => {
    const cols: { parentId: string; items: Category[]; depth: number }[] = [
      { parentId: rootCategoryId, items: topLevelSubs, depth: 0 },
    ];
    for (let i = 0; i < hoverTrail.length; i++) {
      const hoveredId = hoverTrail[i];
      const kids = childrenMap[hoveredId] || [];
      if (kids.length === 0) break;
      cols.push({ parentId: hoveredId, items: kids, depth: i + 1 });
    }
    return cols;
  }, [rootCategoryId, topLevelSubs, hoverTrail, childrenMap]);

  const handleSelect = (id: string) => {
    onChange(id);
    setOpen(false);
  };

  const handleHoverItem = (depth: number, id: string) => {
    setHoverTrail((prev) => {
      const next = prev.slice(0, depth);
      next[depth] = id;
      return next;
    });
  };

  const toggleMobileExpand = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setMobileExpanded((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const openLeftward = useMemo(() => {
    if (!anchorRect || isMobile) return false;
    const vw = window.innerWidth;
    // Open nested sub-columns toward the left when the trigger is in the right half
    // and there isn't comfortable room for 2+ columns to its right.
    return anchorRect.left + COL_WIDTH * 2 + 12 > vw && anchorRect.right > vw / 2;
  }, [anchorRect, isMobile]);

  // Compute safe fixed positioning so nested flyouts never clip outside the viewport
  const menuStyle = useMemo<React.CSSProperties>(() => {
    if (!anchorRect) return { opacity: 0, pointerEvents: 'none' };
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const spaceBelow = vh - anchorRect.bottom - 10;
    const spaceAbove = anchorRect.top - 10;
    const openUpward = spaceBelow < 210 && spaceAbove > spaceBelow;
    const maxH = Math.max(140, Math.min(MENU_MAX_HEIGHT, openUpward ? spaceAbove : spaceBelow));

    const base: React.CSSProperties = {
      position: 'fixed',
      zIndex: 80,
      maxHeight: `${maxH}px`,
      ...(openUpward
        ? { bottom: `${vh - anchorRect.top + 4}px` }
        : { top: `${anchorRect.bottom + 4}px` }),
    };

    if (isMobile) {
      const width = Math.max(240, Math.min(anchorRect.width, vw - 16));
      const left = Math.max(8, Math.min(anchorRect.left, vw - width - 8));
      return { ...base, left: `${left}px`, width: `${width}px` };
    }

    // Anchor column 0 steadily to the trigger's right edge when expanding left,
    // or to its left edge when expanding right — prevents jumping on hover.
    if (openLeftward) {
      const rightOffset = Math.max(8, vw - anchorRect.right);
      return { ...base, right: `${rightOffset}px`, maxWidth: `${anchorRect.right - 8}px` };
    }
    const leftOffset = Math.max(8, Math.min(anchorRect.left, vw - COL_WIDTH - 8));
    return { ...base, left: `${leftOffset}px`, maxWidth: `${vw - leftOffset - 8}px` };
  }, [anchorRect, isMobile, openLeftward]);

  const renderMobileTree = (items: Category[], depth: number): React.ReactNode => {
    return items.map((cat) => {
      const kids = childrenMap[cat.id] || [];
      const hasKids = kids.length > 0;
      const isExpanded = Boolean(mobileExpanded[cat.id]);
      const isSelected = value === cat.id;

      return (
        <div key={cat.id}>
          <div
            className={`flex items-center gap-1 pr-2 py-1.5 rounded-md cursor-pointer transition-colors ${
              isSelected
                ? 'bg-blue-50 text-blue-800 font-semibold'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
            style={{ paddingLeft: `${8 + depth * 14}px` }}
            onClick={() => handleSelect(cat.id)}
          >
            {hasKids ? (
              <button
                type="button"
                onClick={(e) => toggleMobileExpand(e, cat.id)}
                className="p-0.5 text-slate-500 hover:text-slate-800 hover:bg-slate-200/70 rounded shrink-0"
                aria-label={isExpanded ? `Collapse ${cat.name}` : `Expand ${cat.name}`}
              >
                {isExpanded ? (
                  <ChevronDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5" />
                )}
              </button>
            ) : (
              <span className="w-4.5 shrink-0" />
            )}
            <span className="flex-1 text-sm truncate">{cat.name}</span>
            {hasKids && (
              <span className="text-[10px] font-medium text-slate-400 shrink-0 tabular-nums">
                {kids.length}
              </span>
            )}
            {isSelected && <Check className="w-3.5 h-3.5 text-blue-700 shrink-0" />}
          </div>
          {hasKids && isExpanded && <div>{renderMobileTree(kids, depth + 1)}</div>}
        </div>
      );
    });
  };

  return (
    <>
      <div className="relative">
        <button
          ref={triggerRef}
          type="button"
          disabled={isDisabled}
          onClick={() => (open ? setOpen(false) : openMenu())}
          className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-sm text-left border rounded-lg transition-colors ${
            isDisabled
              ? 'bg-slate-50 text-slate-400 border-slate-200 cursor-not-allowed'
              : open
                ? 'bg-white text-slate-900 border-blue-600 ring-2 ring-blue-600/20'
                : 'bg-white text-slate-900 border-slate-300 hover:border-slate-400'
          }`}
          aria-haspopup="listbox"
          aria-expanded={open}
        >
          <span className={`truncate flex-1 ${!selectedLabel ? 'text-slate-500' : 'text-slate-900'}`}>
            {isDisabled
              ? 'No subcategories for this category'
              : selectedLabel || '— None (Optional) —'}
          </span>
          <span className="flex items-center gap-1 shrink-0">
            {!isDisabled && value && (
              <span
                role="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.stopPropagation();
                  onChange('');
                }}
                title="Clear subcategory"
                className="p-0.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded"
              >
                <X className="w-3.5 h-3.5" />
              </span>
            )}
            <ChevronDown
              className={`w-4 h-4 text-slate-500 transition-transform ${open ? 'rotate-180' : ''}`}
            />
          </span>
        </button>
      </div>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            style={menuStyle}
            className="bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden flex flex-col"
            role="listbox"
          >
            {isMobile ? (
              <div className="p-1.5 overflow-y-auto flex-1">
                <button
                  type="button"
                  onClick={() => handleSelect('')}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 text-sm rounded-md transition-colors ${
                    !value
                      ? 'bg-blue-50 text-blue-800 font-semibold'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <span>— None (Optional) —</span>
                  {!value && <Check className="w-3.5 h-3.5 text-blue-700 shrink-0" />}
                </button>
                <div className="my-1 border-t border-slate-100" />
                {renderMobileTree(topLevelSubs, 0)}
              </div>
            ) : (
              <div
                className={`flex overflow-x-auto overflow-y-hidden ${
                  openLeftward ? 'flex-row-reverse' : 'flex-row'
                }`}
              >
                {columns.map((col, colIdx) => {
                  const isFirstCol = colIdx === 0;
                  const parentName = !isFirstCol ? categoryMap[col.parentId]?.name : '';
                  const borderClass = isFirstCol
                    ? ''
                    : openLeftward
                      ? 'border-r border-slate-200'
                      : 'border-l border-slate-200';

                  return (
                    <div
                      key={`${col.parentId}-${colIdx}`}
                      style={{ width: `${COL_WIDTH}px`, minWidth: `${COL_WIDTH}px` }}
                      className={`flex flex-col max-h-[280px] overflow-y-auto p-1.5 ${borderClass} ${
                        colIdx > 0 ? 'bg-slate-50/40' : 'bg-white'
                      }`}
                    >
                      {isFirstCol ? (
                        <>
                          <button
                            type="button"
                            onClick={() => handleSelect('')}
                            onMouseEnter={() => setHoverTrail([])}
                            className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 text-sm rounded-lg text-left transition-colors ${
                              !value
                                ? 'bg-blue-50 text-blue-800 font-semibold'
                                : 'text-slate-600 hover:bg-slate-100'
                            }`}
                          >
                            <span className="truncate">— None (Optional) —</span>
                            {!value && <Check className="w-3.5 h-3.5 text-blue-700 shrink-0" />}
                          </button>
                          <div className="my-1 border-t border-slate-100" />
                        </>
                      ) : (
                        <div className="px-2.5 py-1.5 mb-1 border-b border-slate-100 flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide truncate">
                            {parentName}
                          </span>
                          <span className="text-[10px] text-slate-400 tabular-nums shrink-0">
                            {col.items.length}
                          </span>
                        </div>
                      )}

                      {col.items.map((cat) => {
                        const hasKids = (childrenMap[cat.id]?.length ?? 0) > 0;
                        const isHovered = hoverTrail[colIdx] === cat.id;
                        const isSelected = value === cat.id;
                        const isInSelectedPath = !isSelected && selectedAncestorIds.has(cat.id);

                        return (
                          <button
                            key={cat.id}
                            type="button"
                            onMouseEnter={() => handleHoverItem(colIdx, cat.id)}
                            onFocus={() => handleHoverItem(colIdx, cat.id)}
                            onClick={() => handleSelect(cat.id)}
                            className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 text-sm rounded-lg text-left transition-colors ${
                              isSelected
                                ? 'bg-blue-700 text-white font-semibold'
                                : isHovered
                                  ? 'bg-blue-50 text-blue-800 font-medium'
                                  : isInSelectedPath
                                    ? 'bg-blue-50/60 text-blue-700 font-medium'
                                    : 'text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            <span className="truncate flex-1">{cat.name}</span>
                            <span className="flex items-center gap-1 shrink-0">
                              {isSelected && <Check className="w-3.5 h-3.5 shrink-0" />}
                              {hasKids && (
                                <span
                                  className={`text-[10px] px-1.5 py-0.5 rounded-full tabular-nums ${
                                    isSelected
                                      ? 'bg-white/20 text-white'
                                      : isHovered
                                        ? 'bg-blue-100 text-blue-700'
                                        : 'bg-slate-100 text-slate-500'
                                  }`}
                                >
                                  {childrenMap[cat.id].length}
                                </span>
                              )}
                              {hasKids &&
                                (openLeftward ? (
                                  <ChevronLeft
                                    className={`w-3.5 h-3.5 shrink-0 ${
                                      isSelected
                                        ? 'text-white/90'
                                        : isHovered
                                          ? 'text-blue-700'
                                          : 'text-slate-400'
                                    }`}
                                  />
                                ) : (
                                  <ChevronRight
                                    className={`w-3.5 h-3.5 shrink-0 ${
                                      isSelected
                                        ? 'text-white/90'
                                        : isHovered
                                          ? 'text-blue-700'
                                          : 'text-slate-400'
                                    }`}
                                  />
                                ))}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            )}
            <div className="px-2.5 py-1.5 bg-slate-50 border-t border-slate-200 text-[11px] text-slate-500 flex items-center justify-between gap-2">
              <span>
                {isMobile
                  ? 'Tap arrow to expand · Tap name to select'
                  : 'Hover to browse nested subcategories · Click any item to select'}
              </span>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
