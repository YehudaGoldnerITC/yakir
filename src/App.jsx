import { useEffect, useMemo, useRef, useState } from "react";
import { timelineItems } from "./content";

const STORAGE_KEY = "yakir-mediation-image-annotations";
const IMAGE_ORDER_KEY = "yakir-mediation-image-order-v2";

function getStoredJson(key, fallback) {
  try {
    const stored = localStorage.getItem(key);
    return stored ? JSON.parse(stored) : fallback;
  } catch {
    return fallback;
  }
}

function sortShotsByVisualContent(screenshots) {
  return [...screenshots].sort(
    (first, second) => screenshots.indexOf(first) - screenshots.indexOf(second)
  );
}

function applySavedShotOrder(screenshots, savedOrder) {
  if (!savedOrder?.length) return screenshots;
  const shotBySrc = new Map(screenshots.map((shot) => [shot.src, shot]));
  const ordered = savedOrder.map((src) => shotBySrc.get(src)).filter(Boolean);
  const missing = screenshots.filter((shot) => !savedOrder.includes(shot.src));
  return [...ordered, ...missing];
}

function Gallery({
  itemId,
  screenshots,
  onOpen,
  annotationCounts,
  onReorder,
  onSortChronological,
  onResetOrder,
}) {
  const [draggedSrc, setDraggedSrc] = useState(null);
  const [dropTargetSrc, setDropTargetSrc] = useState(null);
  const draggedRecentlyRef = useRef(false);

  const moveShot = (targetSrc) => {
    if (!draggedSrc || draggedSrc === targetSrc) return;
    const fromIndex = screenshots.findIndex((shot) => shot.src === draggedSrc);
    const toIndex = screenshots.findIndex((shot) => shot.src === targetSrc);
    if (fromIndex === -1 || toIndex === -1) return;

    const next = [...screenshots];
    const [dragged] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, dragged);
    onReorder(itemId, next);
  };

  const finishDrag = () => {
    setDraggedSrc(null);
    setDropTargetSrc(null);
    draggedRecentlyRef.current = true;
    window.setTimeout(() => {
      draggedRecentlyRef.current = false;
    }, 0);
  };

  return (
    <>
      <div className="gallery-tools">
        <button type="button" className="toolbar-btn compact" onClick={() => onSortChronological(itemId)}>
          סדר לפי תוכן
        </button>
        <button type="button" className="toolbar-btn compact" onClick={() => onResetOrder(itemId)}>
          איפוס סדר
        </button>
        <span>אפשר לגרור תמונה למיקום אחר</span>
      </div>
      <div className="gallery-grid sortable-gallery">
        {screenshots.map((shot, index) => {
          const count = annotationCounts[shot.src] || 0;
          const dragging = draggedSrc === shot.src;
          const dropTarget = dropTargetSrc === shot.src && draggedSrc !== shot.src;
          return (
            <button
              key={shot.src}
              className={`shot-card draggable-shot${dragging ? " dragging" : ""}${dropTarget ? " drop-target" : ""}`}
              draggable
              onClick={() => {
                if (!draggedRecentlyRef.current) onOpen(shot);
              }}
              onDragStart={(event) => {
                setDraggedSrc(shot.src);
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setData("text/plain", shot.src);
              }}
              onDragEnter={(event) => {
                event.preventDefault();
                setDropTargetSrc(shot.src);
              }}
              onDragOver={(event) => {
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
              }}
              onDrop={(event) => {
                event.preventDefault();
                moveShot(shot.src);
                finishDrag();
              }}
              onDragEnd={finishDrag}
              type="button"
            >
              <span className="drag-handle" aria-hidden="true">⋮⋮</span>
              <span className="shot-order">{index + 1}</span>
              <img src={shot.src} alt={shot.alt} loading="lazy" draggable="false" />
              {count > 0 ? <span className="shot-badge">{count}</span> : null}
            </button>
          );
        })}
      </div>
    </>
  );
}

function AudioCard({ audio }) {
  if (!audio) return null;
  return (
    <div className="audio-card compact">
      <strong>{audio.label}</strong>
      <audio controls preload="none" src={audio.src}>
        הדפדפן לא תומך בנגן שמע.
      </audio>
    </div>
  );
}

function TimelineNav({ items, activeId }) {
  return (
    <aside className="timeline-nav">
      <div className="timeline-nav-inner">
        <p className="timeline-nav-kicker">תחנות</p>
        <div className="timeline-rail" />
        <div className="timeline-stations">
          {items.map((item, index) => {
            const active = item.id === activeId;
            return (
              <a
                key={item.id}
                href={`#${item.id}`}
                className={active ? "station active" : "station"}
              >
                <span className="station-dot">{String(index + 1).padStart(2, "0")}</span>
                <span className="station-copy">
                  <strong>{item.navLabel}</strong>
                  <small>{item.period}</small>
                </span>
              </a>
            );
          })}
        </div>
      </div>
    </aside>
  );
}

function TimelineItem({
  item,
  index,
  onOpen,
  annotationCounts,
  onReorder,
  onSortChronological,
  onResetOrder,
}) {
  return (
    <article id={item.id} className="timeline-item cinematic">
      <div className="timeline-node">{String(index + 1).padStart(2, "0")}</div>
      <div className="timeline-body">
        <div className="timeline-period">{item.period}</div>
        <h2 className="timeline-title">{item.title}</h2>
        <Gallery
          itemId={item.id}
          screenshots={item.screenshots}
          onOpen={onOpen}
          annotationCounts={annotationCounts}
          onReorder={onReorder}
          onSortChronological={onSortChronological}
          onResetOrder={onResetOrder}
        />
        <AudioCard audio={item.audio} />
      </div>
    </article>
  );
}

function Lightbox({ shot, onClose, annotations, onSaveAnnotations, onNavigate, canGoPrevious, canGoNext }) {
  const [markMode, setMarkMode] = useState(false);
  const [draftRect, setDraftRect] = useState(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const stageRef = useRef(null);
  const startPointRef = useRef(null);

  useEffect(() => {
    setMarkMode(false);
    setDraftRect(null);
    setIsDrawing(false);
    startPointRef.current = null;
  }, [shot?.src]);

  useEffect(() => {
    if (!shot) return undefined;

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        onClose();
      }

      if (event.key === "ArrowLeft") {
        onNavigate(1);
      }

      if (event.key === "ArrowRight") {
        onNavigate(-1);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, onNavigate, shot]);

  if (!shot) return null;

  const getRelativePoint = (event) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return null;
    const x = Math.min(Math.max(event.clientX - rect.left, 0), rect.width);
    const y = Math.min(Math.max(event.clientY - rect.top, 0), rect.height);
    return {
      x: x / rect.width,
      y: y / rect.height,
    };
  };

  const startDraw = (event) => {
    if (!markMode) return;
    const point = getRelativePoint(event);
    if (!point) return;
    startPointRef.current = point;
    setIsDrawing(true);
    setDraftRect({ x: point.x, y: point.y, width: 0, height: 0 });
  };

  const moveDraw = (event) => {
    if (!markMode || !isDrawing || !startPointRef.current) return;
    const point = getRelativePoint(event);
    if (!point) return;

    const start = startPointRef.current;
    const x = Math.min(start.x, point.x);
    const y = Math.min(start.y, point.y);
    const width = Math.abs(point.x - start.x);
    const height = Math.abs(point.y - start.y);

    setDraftRect({ x, y, width, height });
  };

  const endDraw = () => {
    if (!markMode || !isDrawing || !draftRect) return;
    setIsDrawing(false);
    startPointRef.current = null;

    if (draftRect.width < 0.02 || draftRect.height < 0.02) {
      setDraftRect(null);
      return;
    }

    onSaveAnnotations([
      ...annotations,
      {
        id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
        ...draftRect,
      },
    ]);
    setDraftRect(null);
  };

  const removeAnnotation = (id) => {
    onSaveAnnotations(annotations.filter((annotation) => annotation.id !== id));
  };

  const clearAnnotations = () => {
    onSaveAnnotations([]);
    setDraftRect(null);
  };

  return (
    <div className="lightbox" onClick={onClose} role="presentation">
      <button className="lightbox-close" type="button" onClick={onClose}>
        סגור
      </button>
      <button
        className="lightbox-nav previous"
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          onNavigate(-1);
        }}
        disabled={!canGoPrevious}
        aria-label="תמונה קודמת"
      >
        ‹
      </button>
      <button
        className="lightbox-nav next"
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          onNavigate(1);
        }}
        disabled={!canGoNext}
        aria-label="תמונה הבאה"
      >
        ›
      </button>
      <figure className="lightbox-figure annotate" onClick={(e) => e.stopPropagation()}>
        <div className="lightbox-toolbar">
          <button
            type="button"
            className={markMode ? "toolbar-btn active" : "toolbar-btn"}
            onClick={() => setMarkMode((value) => !value)}
          >
            {markMode ? "סיום סימון" : "מצב סימון"}
          </button>
          <button
            type="button"
            className="toolbar-btn"
            onClick={clearAnnotations}
            disabled={annotations.length === 0}
          >
            נקה סימונים
          </button>
          <span className="toolbar-hint">
            {markMode ? "גרור על התמונה כדי לסמן אזור" : `${annotations.length} סימונים`}
          </span>
        </div>

        <div
          ref={stageRef}
          className={markMode ? "annotatable-stage marking" : "annotatable-stage"}
          onMouseDown={startDraw}
          onMouseMove={moveDraw}
          onMouseUp={endDraw}
          onMouseLeave={endDraw}
        >
          <img src={shot.src} alt={shot.alt} draggable="false" />

          {annotations.map((annotation, index) => (
            <div
              key={annotation.id}
              className="annotation-box"
              style={{
                left: `${annotation.x * 100}%`,
                top: `${annotation.y * 100}%`,
                width: `${annotation.width * 100}%`,
                height: `${annotation.height * 100}%`,
              }}
            >
              <span className="annotation-label">{index + 1}</span>
              <button
                type="button"
                className="annotation-remove"
                onClick={() => removeAnnotation(annotation.id)}
              >
                ×
              </button>
            </div>
          ))}

          {draftRect ? (
            <div
              className="annotation-box draft"
              style={{
                left: `${draftRect.x * 100}%`,
                top: `${draftRect.y * 100}%`,
                width: `${draftRect.width * 100}%`,
                height: `${draftRect.height * 100}%`,
              }}
            />
          ) : null}
        </div>
      </figure>
    </div>
  );
}

export default function App() {
  const [selectedShot, setSelectedShot] = useState(null);
  const [activeId, setActiveId] = useState(timelineItems[0]?.id);
  const [annotationsBySrc, setAnnotationsBySrc] = useState(() => getStoredJson(STORAGE_KEY, {}));
  const [imageOrderByItem, setImageOrderByItem] = useState(() => getStoredJson(IMAGE_ORDER_KEY, {}));

  const orderedTimelineItems = useMemo(
    () =>
      timelineItems.map((item) => ({
        ...item,
        screenshots: applySavedShotOrder(item.screenshots, imageOrderByItem[item.id]),
      })),
    [imageOrderByItem]
  );
  const orderedScreenshots = useMemo(
    () => orderedTimelineItems.flatMap((item) => item.screenshots),
    [orderedTimelineItems]
  );

  const ids = useMemo(() => timelineItems.map((item) => item.id), []);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(annotationsBySrc));
  }, [annotationsBySrc]);

  useEffect(() => {
    localStorage.setItem(IMAGE_ORDER_KEY, JSON.stringify(imageOrderByItem));
  }, [imageOrderByItem]);

  useEffect(() => {
    const sections = ids
      .map((id) => document.getElementById(id))
      .filter(Boolean);

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);

        if (visible[0]?.target?.id) {
          setActiveId(visible[0].target.id);
        }
      },
      {
        threshold: [0.2, 0.45, 0.7],
        rootMargin: "-10% 0px -35% 0px",
      }
    );

    sections.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, [ids]);

  const currentAnnotations = selectedShot ? annotationsBySrc[selectedShot.src] || [] : [];
  const selectedShotIndex = selectedShot
    ? orderedScreenshots.findIndex((shot) => shot.src === selectedShot.src)
    : -1;

  const saveAnnotationsForShot = (nextAnnotations) => {
    if (!selectedShot) return;
    setAnnotationsBySrc((current) => ({
      ...current,
      [selectedShot.src]: nextAnnotations,
    }));
  };

  const saveImageOrder = (itemId, screenshots) => {
    setImageOrderByItem((current) => ({
      ...current,
      [itemId]: screenshots.map((shot) => shot.src),
    }));
  };

  const sortChronological = (itemId) => {
    const item = timelineItems.find((candidate) => candidate.id === itemId);
    if (!item) return;
    saveImageOrder(itemId, sortShotsByVisualContent(item.screenshots));
  };

  const resetImageOrder = (itemId) => {
    setImageOrderByItem((current) => {
      const next = { ...current };
      delete next[itemId];
      return next;
    });
  };

  const navigateLightbox = (direction) => {
    if (selectedShotIndex === -1) return;
    const nextShot = orderedScreenshots[selectedShotIndex + direction];
    if (nextShot) {
      setSelectedShot(nextShot);
    }
  };

  return (
    <>
      <div className="page-bg" />
      <main className="app-shell cinematic-shell">
        <header className="hero cinematic-hero">
          <div className="hero-copy single cinematic-copy">
            <p className="hero-kicker">ציר זמן</p>
            <h1>מה היה לאורך הדרך</h1>
          </div>
        </header>

        <div className="timeline-layout">
          <TimelineNav items={timelineItems} activeId={activeId} />
          <section className="timeline cinematic-list">
            {orderedTimelineItems.map((item, index) => (
              <TimelineItem
                key={item.id}
                item={item}
                index={index}
                onOpen={setSelectedShot}
                annotationCounts={annotationsBySrc}
                onReorder={saveImageOrder}
                onSortChronological={sortChronological}
                onResetOrder={resetImageOrder}
              />
            ))}
          </section>
        </div>
      </main>

      <Lightbox
        shot={selectedShot}
        onClose={() => setSelectedShot(null)}
        annotations={currentAnnotations}
        onSaveAnnotations={saveAnnotationsForShot}
        onNavigate={navigateLightbox}
        canGoPrevious={selectedShotIndex > 0}
        canGoNext={selectedShotIndex >= 0 && selectedShotIndex < orderedScreenshots.length - 1}
      />
    </>
  );
}
