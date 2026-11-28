import Markdown from "react-markdown";
import rehypeRaw from "rehype-raw";
import remarkGfm from "remark-gfm";
import { parseYouTubeVideoId } from "../lib/youtube";
import { SmartImage } from "./SmartImage";
import { YouTubeEmbed } from "./YouTubeEmbed";

/**
 * Anchor override: a link to a YouTube video becomes the responsive
 * embed. The link text is reused as the video title. Every other link
 * renders as a plain anchor, unchanged.
 */
export const YouTubeAnchor = ({ children, href, ...rest }) => {
  const videoId = parseYouTubeVideoId(href);
  if (!videoId) {
    return (
      <a href={href} {...rest}>
        {children}
      </a>
    );
  }
  const linkText = Array.isArray(children)
    ? children.find((child) => typeof child === "string")
    : children;
  return (
    <YouTubeEmbed
      id={videoId}
      title={typeof linkText === "string" ? linkText : undefined}
    />
  );
};

/**
 * Iframe override: only YouTube embed URLs survive. Any other iframe in
 * raw markdown is dropped, so raw HTML cannot bring arbitrary frames
 * into the page.
 */
export const YouTubeIframe = ({ ...rest }) => {
  const videoId = parseYouTubeVideoId(rest.src);
  if (!videoId) {
    return null;
  }
  return <YouTubeEmbed id={videoId} title={rest.title} />;
};

/**
 * Renders GitHub-flavoured markdown with raw HTML support.
 * Accepts a `className` prop applied to a wrapping div — react-markdown@10
 * removed `className` from the root `<Markdown>` element, so the class
 * must live on a wrapper.
 */
export const MarkdownContent = ({
  children,
  className,
  rehypePlugins = [],
}) => {
  return (
    <div className={className}>
      <Markdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeRaw, ...rehypePlugins]}
        components={{
          img: SmartImage,
          a: YouTubeAnchor,
          iframe: YouTubeIframe,
        }}
      >
        {children}
      </Markdown>
    </div>
  );
};
