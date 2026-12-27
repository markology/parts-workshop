"use client";

import {
  Plus,
  Settings,
  X,
  Minus,
  Save,
  SaveAll,
  Check,
  LoaderCircle,
  MailPlus,
  Mail,
  Sparkles,
  User,
  Archive,
} from "lucide-react";
import StudioAssistantButton from "@/components/StudioAssistantButton";
import StudioAssistant from "@/components/StudioAssistant";
import AccountDropdown from "@/components/AccountDropdown";
import { useState, useEffect, useLayoutEffect, useRef, useMemo } from "react";
import { useRouter } from "next/navigation";
import { useUIStore } from "../state/stores/UI";
import { useFlowNodesActions } from "../state/FlowNodesContext";
import { ImpressionList } from "@/features/workspace/constants/Impressions";
import { ImpressionType } from "@/features/workspace/types/Impressions";
import ImpressionSidebar from "./SideBar/Impressions/ImpressionSidebar";
import { SidebarImpression } from "@/features/workspace/types/Sidebar";
import { useWorkingStore } from "../state/stores/useWorkingStore";
import { NodeBackgroundColors } from "../constants/Nodes";
import {
  getImpressionBaseColors,
  getImpressionPillFontColor,
} from "../constants/ImpressionColors";
import { useSidebarStore } from "../state/stores/Sidebar";
import { useSession, signOut } from "next-auth/react";
import Image from "next/image";
import { useAutoSave } from "../state/hooks/useAutoSave";
import { useSaveMap } from "../state/hooks/useSaveMap";
import { toast } from "react-hot-toast";
import { useThemeContext } from "@/state/context/ThemeContext";
import { useTheme } from "@/features/workspace/hooks/useTheme";
import { HelpCircle } from "lucide-react";
import { useIsMobile } from "@/hooks/useIsMobile";
const FloatingActionButtons = () => {
  const isMobile = useIsMobile();
  const [activeButton, setActiveButton] = useState<string | null>(null);
  const [windowWidth, setWindowWidth] = useState(0);
  const [impressionDropdownStates, setImpressionDropdownStates] = useState<
    Partial<Record<ImpressionType, boolean>>
  >({
    emotion: true,
    thought: true,
    sensation: true,
    behavior: true,
    other: true,
  });
  const [isSearchExpanded, setIsSearchExpanded] = useState(false);
  const searchInputContainerRef = useRef<HTMLDivElement>(null);
  const searchBoxRef = useRef<HTMLDivElement>(null);
  const menuWidthRef = useRef<number>(0);
  const [chatboxPosition, setChatboxPosition] = useState<{
    top: number;
    right: number;
  } | null>(null);
  // Use actions-only hook to prevent re-renders when nodes/edges change
  const { createNode } = useFlowNodesActions();
  const menuRef = useRef<HTMLDivElement>(null);
  const impressionsRef = useRef<HTMLDivElement>(null);
  const profileDropdownRef = useRef<HTMLDivElement>(null);
  const { isDark } = useThemeContext();
  const theme = useTheme();

  const showImpressionModal = useUIStore((s) => s.showImpressionModal);
  const setShowFeedbackModal = useUIStore((s) => s.setShowFeedbackModal);
  const shouldCollapseSidebar = useUIStore((s) => s.shouldCollapseSidebar);
  const setShouldCollapseSidebar = useUIStore(
    (s) => s.setShouldCollapseSidebar
  );
  const selectedPartId = useUIStore((s) => s.selectedPartId);
  const setSelectedPartId = useUIStore((s) => s.setSelectedPartId);
  const setShouldAutoEditPart = useUIStore((s) => s.setShouldAutoEditPart);
  const setShowPartsBankDrawer = useUIStore((s) => s.setShowPartsBankDrawer);
  const showPartDetailImpressionInput = useUIStore(
    (s) => s.showPartDetailImpressionInput
  );
  const [showRelationshipTypeModal, setShowRelationshipTypeModal] =
    useState(false);
  const { isSaving, saveCheck } = useAutoSave();
  const saveMap = useSaveMap();
  const [localIsSaving, setLocalIsSaving] = useState(false);
  const [localSaveCheck, setLocalSaveCheck] = useState(false);
  const optionItems = [
    {
      key: "3d-body-map",
      title: "3D Body Map",
      description:
        "Place sensations and parts onto an interactive 3D body map.",
      image: "/parts-hero-extended.png",
    },
    {
      key: "ai-exploration",
      title: "AI Exploration",
      description:
        "Ask guided questions and explore parts with an AI companion.",
      image: "/globe.svg",
    },
    {
      key: "free-writing",
      title: "Free Writing",
      description:
        "Open a focused space to write without distractions or limits.",
      image: "/parts-hero.jpg",
    },
    {
      key: "journal-analysis",
      title: "Journal Analysis",
      description:
        "Surface insights, patterns, and tags across your journal entries.",
      image: "/parts-hero-extended-blend.png",
    },
    {
      key: "affirmations",
      title: "Affirmations",
      description:
        "Generate supportive statements tailored to how your parts feel.",
      image: "/window.svg",
    },
    {
      key: "resources",
      title: "Resources",
      description:
        "Keep practices, references, and links close to your current work.",
      image: "/file.svg",
    },
  ];

  const impressions = useWorkingStore((s) => s.sidebarImpressions);
  const { setActiveSidebarNode } = useSidebarStore();

  // Handle click outside and escape key for chatbox
  useEffect(() => {
    if (!isSearchExpanded) {
      return;
    }

    const handleClickOutside = (event: MouseEvent) => {
      if (
        searchBoxRef.current &&
        !searchBoxRef.current.contains(event.target as Node)
      ) {
        handleSearchClose();
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        handleSearchClose();
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isSearchExpanded]);

  // Scroll to bottom of chat messages

  // Track window width for responsive behavior
  useEffect(() => {
    const updateWindowWidth = () => {
      setWindowWidth(window.innerWidth);
    };
    updateWindowWidth();
    window.addEventListener("resize", updateWindowWidth);
    return () => window.removeEventListener("resize", updateWindowWidth);
  }, []);

  useEffect(() => {
    if (isMobile === false) {
      setActiveButton("action");
      setShowRelationshipTypeModal(true);
      return;
    }
    if (isMobile === true) {
      setActiveButton(null);
      setShowRelationshipTypeModal(false);
    }
  }, [isMobile]);

  // When a part detail panel opens (selectedPartId), hide the action menu.
  // When it closes, restore the action menu to its default visible state.
  // Measure input position when chatbox opens or window resizes
  useLayoutEffect(() => {
    const updatePosition = () => {
      if (isSearchExpanded && searchInputContainerRef.current) {
        const rect = searchInputContainerRef.current.getBoundingClientRect();
        setChatboxPosition({
          top: rect.top,
          right: window.innerWidth - rect.right,
        });
      } else {
        setChatboxPosition(null);
      }
    };

    updatePosition();

    if (isSearchExpanded) {
      window.addEventListener("resize", updatePosition);
      window.addEventListener("scroll", updatePosition, true);
      return () => {
        window.removeEventListener("resize", updatePosition);
        window.removeEventListener("scroll", updatePosition, true);
      };
    }
  }, [isSearchExpanded]);

  // Measure menu width when it opens - use useLayoutEffect for synchronous measurement
  useLayoutEffect(() => {
    if (showRelationshipTypeModal && !selectedPartId && menuRef.current) {
      // Measure synchronously before paint to minimize delay
      const menuElement = menuRef.current?.querySelector("div") as HTMLElement;
      if (menuElement) {
        // Force a layout calculation by reading offsetWidth
        const width = menuElement.offsetWidth;
        if (width > 0) {
          menuWidthRef.current = width;
        } else {
          // If width is 0, the menu might still be animating, so measure again
          requestAnimationFrame(() => {
            const newWidth = menuElement.offsetWidth;
            if (newWidth > 0) {
              menuWidthRef.current = newWidth;
            }
          });
        }
      }
    }
  }, [showRelationshipTypeModal, selectedPartId]);

  // Handle collapse trigger from PartDetailPanel
  useEffect(() => {
    if (shouldCollapseSidebar) {
      // Collapse the options menu and sidebar
      setActiveButton(null);
      setShowRelationshipTypeModal(false);
    }
  }, [shouldCollapseSidebar, setShouldCollapseSidebar]);

  const handleSearchClose = () => {
    // Start the collapse animation
    setIsSearchExpanded(false);
  };

  const handleSave = async () => {
    setLocalIsSaving(true);
    setLocalSaveCheck(false);

    try {
      await saveMap.mutateAsync(undefined);
      setLocalIsSaving(false);
      setLocalSaveCheck(true);
      setTimeout(() => setLocalSaveCheck(false), 1000);
    } catch (error) {
      setLocalIsSaving(false);
      toast.error("Failed to save map");
    }
  };

  const onDragStart = (
    event: React.DragEvent<HTMLDivElement>,
    draggableId: string,
    type: ImpressionType
  ) => {
    // Get the impression data
    const impression = impressions[type]?.[draggableId];

    if (!impression) {
      console.error("Impression not found:", type, draggableId);
      event.preventDefault();
      return;
    }

    // Set data for drop handling - same as ImpressionDisplay
    event.dataTransfer.setData(
      "parts-workshop/sidebar-impression",
      JSON.stringify({ type, id: draggableId })
    );

    // set ActiveSideBarNode - same pattern as ImpressionDisplay
    const activeSideBarNode = impressions[type]?.[draggableId];
    setActiveSidebarNode(activeSideBarNode?.id || null, type);
    event.dataTransfer.effectAllowed = "move";

    // Create a custom drag image from the element itself to ensure it appears
    const dragElement = event.currentTarget as HTMLElement;
    const rect = dragElement.getBoundingClientRect();

    // Create a temporary element for the drag image
    const dragImage = document.createElement("div");
    dragImage.innerHTML = dragElement.innerHTML;
    dragImage.style.cssText = window.getComputedStyle(dragElement).cssText;
    dragImage.style.position = "absolute";
    dragImage.style.top = "-9999px";
    dragImage.style.opacity = "0.8";
    dragImage.style.pointerEvents = "none";
    document.body.appendChild(dragImage);

    // Calculate offset to maintain cursor position
    const offsetX = event.clientX - rect.left;
    const offsetY = event.clientY - rect.top;
    event.dataTransfer.setDragImage(dragImage, offsetX, offsetY);

    // Clean up after a short delay
    setTimeout(() => {
      if (document.body.contains(dragImage)) {
        document.body.removeChild(dragImage);
      }
    }, 0);

    console.log("Drag started:", {
      type,
      id: draggableId,
      label: impression.label,
    });
  };

  // Don't close the menu when clicking outside - it should only close when clicking the X button

  // Close dropdown when canvas pane is clicked
  useEffect(() => {
    const handlePaneClick = () => {};
    window.addEventListener("workspace-pane-click", handlePaneClick);
    return () =>
      window.removeEventListener("workspace-pane-click", handlePaneClick);
  }, []);

  useEffect(() => {
    if (!activeButton || activeButton !== "options") {
      return;
    }

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setActiveButton(null);
        setShowRelationshipTypeModal(false);
      }
    };

    document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
  }, [activeButton]);

  const isOptionsOpen = activeButton === "options";

  const closeOptionsModal = () => {
    // Restore left column/actions when closing options
    setActiveButton("action");
    setShowRelationshipTypeModal(true);
  };

  const handleActionClick = (action: string, event?: React.MouseEvent) => {
    if (event) {
      event.stopPropagation();
    }

    // If the assistant chat is open and another action is clicked, close the chat first.
    if (isSearchExpanded) {
      handleSearchClose();
    }

    if (action === "save") {
      // Save functionality - just execute, don't change any UI state
      handleSave();
      return;
    }

    if (action === "contact") {
      // Allow clicks that land inside the feedback modal to go through without closing it
      setTimeout(() => {
        const activeElement = document.activeElement;
        if (activeElement instanceof HTMLElement) {
          activeElement.blur();
        }
      });

      setShowFeedbackModal(true);
      return;
    }

    // Settings action is now handled by AccountDropdown component directly
    // No need to handle it here

    if (action === "action") {
      // Toggle action button and its associated menu/sidebar only
      if (activeButton === "action") {
        // Close action button's menu and sidebar
        setActiveButton(null);
        setShowRelationshipTypeModal(false);
      } else {
        // Open action button's menu and sidebar
        setActiveButton("action");
        setShowRelationshipTypeModal(true);
      }
      return;
    }

    if (action === "options") {
      // Toggle options button - if active, close everything. If not active, activate it and close action menu
      if (activeButton === "options") {
        // Clicking X on options button closes everything
        closeOptionsModal();
      } else {
        // Clicking options button activates it and closes action menu
        setActiveButton("options");
        setShowRelationshipTypeModal(false);
      }
      return;
    }

    if (activeButton === action) {
      // If clicking the same button, toggle it but keep action button active
      setActiveButton("action"); // Return to action button being active
      // Don't close the relationship type modal - keep it open
    } else {
      // Switch to other button but keep action button active and menu open
      setActiveButton(action);
    }
  };

  const buttons = [
    { icon: Plus, action: "action", label: "Add" },
    { icon: "dots", action: "options", label: "Options" },
    { icon: "save", action: "save", label: "Save" },
    { icon: "contact", action: "contact", label: "Contact" },
    { icon: User, action: "settings", label: "Settings" },
  ];

  const DotsIcon = () => (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
      <circle cx="5" cy="5" r="2" />
      <circle cx="12" cy="5" r="2" />
      <circle cx="19" cy="5" r="2" />
      <circle cx="5" cy="12" r="2" />
      <circle cx="12" cy="12" r="2" />
      <circle cx="19" cy="12" r="2" />
      <circle cx="5" cy="19" r="2" />
      <circle cx="12" cy="19" r="2" />
      <circle cx="19" cy="19" r="2" />
    </svg>
  );

  // Memoize AccountDropdown to prevent re-renders when autosave state changes
  // This keeps it stable across parent re-renders
  // Refs are stable, so we don't need them in dependencies
  const memoizedAccountDropdown = useMemo(
    () => (
      <AccountDropdown
        showDashboard={true}
        showHelp={true}
        showWorkspaceTheme={true}
        themeModeType="none"
        useWorkspaceTheme={true}
        buttonClassName="group w-12 h-12 rounded-full shadow-sm flex items-center justify-center transition-all duration-200 overflow-hidden"
        containerRef={profileDropdownRef as React.RefObject<HTMLElement>}
      />
    ),
    [] // Empty deps - AccountDropdown is memoized and props are stable
  );

  const ButtonComponent = ({
    icon,
    action,
    label,
  }: {
    icon: any;
    action: string;
    label: string;
  }) => {
    const isActive = activeButton === action;
    const isSaveAction = action === "save";
    const isContactAction = action === "contact";
    const isActionButton = action === "action";
    const isOptionsButton = action === "options";
    const showXForAction = isActionButton && showRelationshipTypeModal;
    const showXForOptions = isOptionsButton && isActive;

    return (
      <div className="relative">
        <button
          onClick={(e) => handleActionClick(action, e)}
          className={`
            group
            w-12 h-12 rounded-full 
            shadow-sm
            flex items-center justify-center
            transition-all duration-200
            ${isSaveAction || isContactAction ? "relative" : ""}
            bg-[var(--theme-component)]
            hover:bg-[var(--theme-component-hover)]
            shadow-[var(--theme-button-shadow)]
            theme-light:hover:bg-[image:var(--theme-jazz-gradient)]
            theme-dark:hover:bg-[var(--theme-sub-button-hover)]
            text-[var(--theme-button-text)]
          `}
          title={label}
        >
          {showXForAction ? (
            <X className="w-6 h-6" />
          ) : showXForOptions ? (
            <X className="w-6 h-6" />
          ) : icon === "dots" ? (
            <div className="group-hover:rotate-90 transition-transform">
              <DotsIcon />
            </div>
          ) : icon === Plus ? (
            <div className="group-hover:rotate-90 transition-transform">
              <Plus className="w-6 h-6" />
            </div>
          ) : isSaveAction ? (
            <>
              {(localIsSaving || isSaving) && !(localSaveCheck || saveCheck) ? (
                <LoaderCircle className="w-6 h-6 animate-spin" />
              ) : localSaveCheck || saveCheck ? (
                <Check className="w-6 h-6" />
              ) : (
                <>
                  <SaveAll className="w-6 h-6 opacity-0 group-hover:opacity-100 absolute" />
                  <Save className="w-6 h-6 opacity-100 group-hover:opacity-0" />
                </>
              )}
            </>
          ) : isContactAction ? (
            <>
              <MailPlus className="w-6 h-6 opacity-0 group-hover:opacity-100 absolute" />
              <Mail className="w-6 h-6 opacity-100 group-hover:opacity-0" />
            </>
          ) : null}
        </button>
      </div>
    );
  };

  return (
    <>
      {isSearchExpanded && (
        <div
          className="fixed inset-0 bg-black/35 backdrop-blur-[2px] transition-opacity duration-300 z-[76]"
          onClick={handleSearchClose}
        />
      )}

      {isOptionsOpen && (
        <>
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[85]"
            onClick={closeOptionsModal}
          />
          <div className="fixed inset-0 z-[90] bg-[var(--theme-modal)]">
            <div className="h-full flex flex-col items-center">
              <div
                className="relative w-full max-w-6xl h-full px-6 sm:px-10 lg:px-16 py-6 flex flex-col"
                style={{ animation: "optionsSlideIn 220ms ease-out" }}
              >
                <button
                  onClick={closeOptionsModal}
                  className="absolute top-4 right-4 rounded-full p-2 transition shadow-md bg-white theme-dark:bg-[var(--theme-button)] text-[var(--theme-button-text)] theme-dark:hover:bg-[#1e2125] theme-light:hover:[background-image:var(--theme-jazz-gradient)]"
                  aria-label="Close options"
                >
                  <X className="w-5 h-5" />
                </button>
                <div className="flex flex-col h-full gap-4">
                  <div className="pb-3 border-b border-[var(--theme-border)]">
                    <h2 className="text-2xl font-bold text-[var(--theme-text-primary)]">
                      Quick options
                    </h2>
                    <p className="text-sm mt-1 max-w-3xl text-[var(--theme-text-secondary)]">
                      These spaces are coming soon. Pick where you want to go
                      next and we'll take you there when it's ready.
                    </p>
                  </div>
                  <div className="flex-1 overflow-y-auto pb-4 px-2">
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                      {optionItems.map((item) => (
                        <div
                          key={item.key}
                          className="group h-full rounded-2xl border shadow-sm hover:shadow-md transition-shadow overflow-hidden bg-[var(--theme-elevated)] border-[var(--theme-border)]"
                        >
                          <div className="relative aspect-[4/3] overflow-hidden">
                            <div className="absolute inset-0 bg-gradient-to-br from-purple-500/20 via-blue-500/10 to-transparent" />
                            <Image
                              src={item.image}
                              alt={item.title}
                              fill
                              sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
                              className="object-cover transition-transform duration-500 group-hover:scale-105"
                              priority={false}
                            />
                            <div className="absolute top-3 left-3 inline-flex items-center gap-2 rounded-full bg-black/60 backdrop-blur px-3 py-1 text-xs font-semibold text-white uppercase tracking-wide">
                              Coming soon
                            </div>
                            {[
                              "free-writing",
                              "ai-exploration",
                              "journal-analysis",
                            ].includes(item.key) && (
                              <div className="absolute top-3 right-3 inline-flex items-center gap-1 rounded-full bg-white/85 backdrop-blur px-3 py-1 text-xs font-semibold text-purple-600 shadow-sm">
                                <Sparkles className="w-4 h-4" />
                                AI
                              </div>
                            )}
                          </div>
                          <div className="p-4 flex flex-col gap-2">
                            <h3 className="text-lg font-semibold text-[var(--theme-text-primary)]">
                              {item.title}
                            </h3>
                            <p className="text-sm leading-relaxed text-[var(--theme-text-secondary)]">
                              {item.description}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </>
      )}

      {isSearchExpanded && chatboxPosition && (
        <StudioAssistant
          isOpen={isSearchExpanded}
          onClose={handleSearchClose}
          position={chatboxPosition}
        />
      )}

      {/* Plus button and 9 dots on the left */}
      <div
        className={`absolute top-4 left-4 flex flex-row gap-3 items-center`}
        style={{
          zIndex: showPartDetailImpressionInput
            ? 49
            : selectedPartId && windowWidth < 1400
              ? 49
              : selectedPartId
                ? 51
                : showImpressionModal
                  ? 49
                  : 50,
          pointerEvents:
            showImpressionModal || showPartDetailImpressionInput
              ? "none"
              : "auto",
        }}
      >
        {/* Plus/X button - slides to end of options pill when menu opens */}
        <div
          className="relative"
          style={{
            transform: selectedPartId
              ? "translateX(0)"
              : showRelationshipTypeModal && !selectedPartId && !isMobile
                ? `translateX(calc(${menuWidthRef.current || 0}px + 16px))`
                : "translateX(0)",
            transition: "transform 0.3s cubic-bezier(0.4, 0.0, 0.2, 1)",
            zIndex:
              showImpressionModal || showPartDetailImpressionInput
                ? 30
                : showRelationshipTypeModal
                  ? 76
                  : 75,
            pointerEvents:
              showImpressionModal || showPartDetailImpressionInput
                ? "none"
                : "auto",
          }}
        >
          <ButtonComponent icon={Plus} action="action" label="Add" />
        </div>

        {/* 9 dots button - stays to the right of +/X */}
        <div
          className="relative"
          style={{
            transform: selectedPartId
              ? "translateX(0)"
              : showRelationshipTypeModal && !selectedPartId && !isMobile
                ? `translateX(calc(${menuWidthRef.current || 0}px + 16px))`
                : "translateX(0)",
            transition: "transform 0.3s cubic-bezier(0.4, 0.0, 0.2, 1)",
            zIndex:
              showImpressionModal || showPartDetailImpressionInput
                ? 30
                : showRelationshipTypeModal
                  ? 76
                  : 75,
            pointerEvents:
              showImpressionModal || showPartDetailImpressionInput
                ? "none"
                : "auto",
          }}
        >
          <ButtonComponent icon="dots" action="options" label="Options" />
        </div>

        <div
          className="relative hidden md:block"
          style={{
            transform: selectedPartId
              ? "translateX(0)"
              : showRelationshipTypeModal && !selectedPartId && !isMobile
                ? `translateX(calc(${menuWidthRef.current || 0}px + 16px))`
                : "translateX(0)",
            transition: "transform 0.3s cubic-bezier(0.4, 0.0, 0.2, 1)",
            zIndex:
              showImpressionModal || showPartDetailImpressionInput
                ? 30
                : showRelationshipTypeModal
                  ? 76
                  : 75,
            pointerEvents:
              showImpressionModal || showPartDetailImpressionInput
                ? "none"
                : "auto",
          }}
        >
          <button
            type="button"
            onClick={() => setShowPartsBankDrawer(true)}
            className="group w-12 h-12 rounded-full shadow-sm flex items-center justify-center transition-all duration-200 bg-[var(--theme-component)] hover:bg-[var(--theme-component-hover)] shadow-[var(--theme-button-shadow)] theme-light:hover:bg-[image:var(--theme-jazz-gradient)] theme-dark:hover:bg-[var(--theme-sub-button-hover)] text-[var(--theme-button-text)]"
            title="Parts Bank"
            aria-label="Open Parts Bank"
            data-parts-bank-trigger
          >
            <Archive className="w-5 h-5" />
          </button>
        </div>

        {/* Impressions window underneath the + button */}
        {activeButton === "action" && (
          <div
            ref={impressionsRef}
            className="absolute top-16 left-0 mt-2 rounded-lg shadow-xl h-[calc(100dvh-180px)] max-h-[calc(100vh-160px)] overflow-hidden flex flex-col backdrop-blur-xl bg-[var(--theme-component)] theme-light:bg-[rgba(255, 255, 255, 0.92)] border-none theme-dark:border-t-[1px_solid_rgb(27_27_27/25%)] theme-light:border-t-[1px_solid_#d3d3d340] w-[min(313px,calc(100vw-2rem))]"
            style={{
              zIndex:
                showImpressionModal || showPartDetailImpressionInput ? 30 : 100,
              transform: "scaleX(0)",
              transformOrigin: "left center",
              animation:
                "expandMenu 0.3s cubic-bezier(0.4, 0.0, 0.2, 1) forwards",
              pointerEvents:
                showImpressionModal || showPartDetailImpressionInput
                  ? "none"
                  : "auto",
            }}
          >
            <div className="pt-[10px] pb-[15px] px-[10px] h-full flex flex-col">
              <ImpressionSidebar />
            </div>
          </div>
        )}
      </div>

      {/* Quick Action Menu (shown when "Add" is clicked) - aligned with impression sidebar */}
      {showRelationshipTypeModal && !selectedPartId && (
        <div
          ref={menuRef}
          className="absolute top-4 z-50 left-[16px] overflow-visible max-w-[calc(100vw-8.5rem)]"
        >
          <div
            className="rounded-full shadow-xl flex items-center overflow-hidden bg-[var(--theme-card)]"
            style={{
              width: "max-content",
              transform: "scaleX(0)",
              transformOrigin: "left center",
              animation:
                "expandMenu 0.3s cubic-bezier(0.4, 0.0, 0.2, 1) forwards",
            }}
          >
            {/* Part option */}
            <button
              className="px-6 py-3 transition-colors font-medium flex items-center gap-2 relative bg-[var(--theme-component)] hover:bg-[var(--theme-component-hover)] group text-[var(--theme-button-text)]"
              onClick={() => {
                const newNode = createNode("part", "");
                if (newNode && newNode.id) {
                  // Set flag to auto-enable editing when part details panel opens
                  setShouldAutoEditPart(true);
                  // Select the newly created part so the detail panel opens
                  setTimeout(() => {
                    setSelectedPartId(newNode.id);
                  }, 100);
                }
                // Keep action button active so impressions sidebar stays open
                // Keep options menu open
              }}
            >
              Part
              <span className="h-6 px-2 rounded-full flex items-center justify-center text-xs font-medium shadow-sm bg-[var(--theme-sub-button)] theme-dark:hover:bg-[var(--theme-sub-button-hover)] theme-light:group-hover:bg-[image:var(--theme-jazz-gradient)] text-[var(--theme-button-text)]">
                Add
              </span>
            </button>

            <div className="w-px h-6 bg-[var(--theme-border-subtle)]" />

            {/* Relationship option */}
            <button
              className="px-6 py-3 transition-colors font-medium flex items-center gap-2 relative bg-[var(--theme-component)] hover:bg-[var(--theme-component-hover)] light-theme:hover:bg-[image:var(--theme-jazz-gradient)] group text-[var(--theme-button-text)]"
              onClick={() => {
                createNode("relationship", "Choose Relationship Type");
                // Keep action button active so impressions sidebar stays open
                // Keep options menu open
              }}
            >
              Relationship
              <span className="h-6 px-2 rounded-full flex items-center justify-center text-xs font-medium shadow-sm bg-[var(--theme-sub-button)] theme-dark:hover:bg-[var(--theme-sub-button-hover)] theme-light:group-hover:bg-[image:var(--theme-jazz-gradient)] text-[var(--theme-button-text)]">
                Add
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Phone: dedicated bottom-right slot so the trigger stays on-screen
          when the Add menu slides the left cluster and the top-right actions overflow. */}
      <button
        type="button"
        onClick={() => setShowPartsBankDrawer(true)}
        className={`md:hidden fixed bottom-6 right-4 z-[52] w-12 h-12 rounded-full shadow-sm flex items-center justify-center bg-[var(--theme-component)] hover:bg-[var(--theme-component-hover)] text-[var(--theme-button-text)] ${
          selectedPartId ? "hidden" : ""
        }`}
        title="Parts Bank"
        aria-label="Open Parts Bank"
        data-parts-bank-trigger
      >
        <Archive className="w-5 h-5" />
      </button>

      {/* Right side: Assistant input and action buttons */}
      <div className="absolute top-4 right-4 flex flex-row gap-2 md:gap-3 items-start z-50 max-w-[calc(100vw-8.5rem)]">
        {/* Assistant input (hidden when chat open) */}
        <div
          ref={searchInputContainerRef}
          className="relative w-12 md:w-[320px] pointer-events-auto h-[49px] flex items-center"
        >
          <StudioAssistantButton
            onClick={() => setIsSearchExpanded(true)}
            placeholder={isMobile ? "" : "Ask the Studio Assistant"}
            className={`${
              isSearchExpanded ? "opacity-0 pointer-events-none" : "opacity-100"
            } transition-opacity duration-200`}
          />
        </div>

        {/* Other action buttons */}
        <div className="flex flex-row gap-2 md:gap-3 pointer-events-auto">
          {buttons
            .filter((b) => b.action !== "action" && b.action !== "options" && b.action !== "settings")
            .map(({ icon, action, label }) => (
              <ButtonComponent
                key={action}
                icon={icon}
                action={action}
                label={label}
              />
            ))}
          {/* Render AccountDropdown separately to prevent remounting when save state changes */}
          {memoizedAccountDropdown}
        </div>
      </div>
    </>
  );
};

export default FloatingActionButtons;

// Slide-in animation for options panel
const optionsSlideIn = `
@keyframes optionsSlideIn {
  from {
    opacity: 0;
    transform: translateY(12px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
`;

// Inject keyframes globally
if (typeof document !== "undefined") {
  const styleId = "fab-options-slidein";
  if (!document.getElementById(styleId)) {
    const styleEl = document.createElement("style");
    styleEl.id = styleId;
    styleEl.textContent = optionsSlideIn;
    document.head.appendChild(styleEl);
  }
}
