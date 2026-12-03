"use client";

import { useId, useRef, useState } from "react";
import { BookOpen, ChevronRight, Clock, Play, X } from "lucide-react";

type Lesson = {
  id: string;
  title: string;
  course: string;
  content: string;
  media: string | null;
  minutes: number | null;
};

export function LessonList({ lessons }: { lessons: Lesson[] }) {
  const headingId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [lesson, setLesson] = useState<Lesson | null>(null);

  return (
    <>
      <ul className="academy-lesson-list">
        {lessons.map((item) => (
          <li key={item.id}>
            <button
              className="academy-lesson-row"
              type="button"
              aria-haspopup="dialog"
              onClick={() => {
                setLesson(item);
                dialog.current?.showModal();
              }}
            >
              <span className="academy-lesson-icon">
                <BookOpen size={19} aria-hidden="true" />
              </span>
              <span className="academy-lesson-label">
                <strong>{item.title}</strong>
                {item.course && <small>{item.course}</small>}
              </span>
              <span className="academy-lesson-open">
                View lesson <ChevronRight size={17} aria-hidden="true" />
              </span>
            </button>
          </li>
        ))}
      </ul>
      <dialog
        ref={dialog}
        className="academy-lesson-dialog"
        aria-labelledby={headingId}
      >
        {lesson && (
          <div className="academy-lesson-dialog-layout">
            <header>
              <div>
                {lesson.course && <p>{lesson.course}</p>}
                <h2 id={headingId}>{lesson.title}</h2>
                {lesson.minutes !== null && (
                  <span className="academy-lesson-duration">
                    <Clock size={15} aria-hidden="true" /> {lesson.minutes} min
                  </span>
                )}
              </div>
              <form method="dialog">
                <button
                  className="academy-lesson-close"
                  type="submit"
                  aria-label="Close lesson"
                  autoFocus
                >
                  <X size={20} aria-hidden="true" />
                </button>
              </form>
            </header>
            <div className="academy-lesson-reading">
              {lesson.media && (
                <a
                  className="action secondary"
                  href={lesson.media}
                  target="_blank"
                  rel="noreferrer"
                >
                  <Play size={16} aria-hidden="true" /> Open lesson media
                </a>
              )}
              {lesson.content ? (
                <div className="academy-lesson-text">{lesson.content}</div>
              ) : (
                !lesson.media && <p>No lesson content is available.</p>
              )}
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}
