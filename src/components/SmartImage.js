import { memo, useState, useEffect, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import Skeleton from "./ui/skeleton";

const toProxyUrl = (value) =>
  `/api/image-proxy?url=${encodeURIComponent(value)}`;

/**
 * Attachments in a private GitHub repository need the GitHub token, so the
 * browser cannot load them on its own. They go straight to the proxy.
 * @param {string} value - The image source
 * @returns {boolean} - True for a private GitHub attachment
 */
const isPrivateAttachment = (value) =>
  typeof value === "string" &&
  value.startsWith("https://github.com/user-attachments/");

/**
 * Build the attempt list for an image source.
 *
 * 1. A private attachment: the proxy only. The proxy is the only way to
 *    read a private attachment.
 * 2. Every other source: the image itself, then the proxy, then the image
 *    again.
 *
 * @param {string} src - The image source
 * @returns {Array} - The attempts, each with a url
 */
const buildAttempts = (src) => {
  if (!src) return [];
  const proxyUrl = toProxyUrl(src);
  if (isPrivateAttachment(src)) {
    return [{ url: proxyUrl }];
  }
  return [{ url: src }, { url: proxyUrl }, { url: src }];
};

const SmartImageComponent = ({
  src,
  alt,
  className,
  node: _node,
  ...props
}) => {
  const { t } = useTranslation();
  const [status, setStatus] = useState("loading"); // loading, success, failed
  const [attempt, setAttempt] = useState(0);
  const imageRef = useRef(null);

  const attempts = useMemo(() => buildAttempts(src), [src]);
  const current = attempts[attempt];

  useEffect(() => {
    setStatus("loading");
    setAttempt(0);
  }, [src]);

  useEffect(() => {
    // An image that is already in the document (a prerendered page) or in the
    // browser cache can finish loading before React attaches the load
    // handler, so the event is never delivered. The element itself knows.
    const image = imageRef.current;
    if (image && image.complete) {
      setStatus("success");
    }
  }, [src, attempt]);

  const handleError = () => {
    if (attempt + 1 < attempts.length) {
      setStatus("retrying");
      setAttempt((value) => value + 1);
      return;
    }
    setStatus("failed");
  };

  const handleLoad = () => {
    setStatus("success");
  };

  // The image is painted as soon as it loads: it is never hidden behind an
  // opacity or a transform, so the browser can register it as the largest
  // contentful paint without waiting for a React state update. It is
  // positioned so it sits above the placeholder.
  const imageClass = "relative rounded-lg shadow-md my-4 max-w-full h-auto";

  // Markdown renders an image inside a paragraph, where the HTML parser only
  // allows phrasing content: a block element here would be moved out of the
  // paragraph while the server HTML is parsed, and the client tree would no
  // longer match it. Every element below is therefore a "span" laid out as a
  // block.
  const isPending = status === "loading" || status === "retrying";

  return (
    <span
      className={`relative block ${isPending ? "min-h-8" : ""} ${className || ""}`}
    >
      {isPending ? (
        // The placeholder is wrapped: the skeleton carries its own
        // `relative` positioning for the shimmer, which would win over the
        // `absolute` of the same element.
        <span className='absolute inset-0'>
          <Skeleton
            as='span'
            variant='rectangle'
            height='h-full'
            className='w-full h-full rounded-lg'
          />
        </span>
      ) : null}

      {status !== "failed" && (
        // The deployment runs without the Next.js image optimizer
        // (next.config.js sets `images.unoptimized`), so next/image adds
        // nothing but a fixed aspect-ratio box and a duplicated srcset. The
        // plain element paints as soon as the bytes arrive.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          {...props}
          ref={imageRef}
          data-testid='smart-image'
          src={current?.url || ""}
          alt={alt || ""}
          loading='lazy'
          decoding='async'
          referrerPolicy='no-referrer'
          onError={handleError}
          onLoad={handleLoad}
          className={imageClass}
        />
      )}

      {status === "failed" && (
        <span className='flex flex-col items-center justify-center w-full h-64 bg-gray-100 dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-4'>
          <svg
            className='w-12 h-12 text-gray-400 mb-2'
            fill='none'
            stroke='currentColor'
            viewBox='0 0 24 24'
            xmlns='http://www.w3.org/2000/svg'
          >
            <path
              strokeLinecap='round'
              strokeLinejoin='round'
              strokeWidth='2'
              d='M16 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z'
            ></path>
          </svg>
          <span className='text-sm text-gray-500 text-center'>
            {t("smart_image.load_failed", {
              defaultValue: "Image failed to load",
            })}
            <br />
            <a
              href={src}
              target='_blank'
              rel='noopener noreferrer'
              className='text-blue-500 hover:underline'
            >
              {t("smart_image.try_direct_link", {
                defaultValue: "Try direct link",
              })}
            </a>
          </span>
        </span>
      )}
    </span>
  );
};

export const SmartImage = memo(SmartImageComponent);
SmartImage.displayName = "SmartImage";
