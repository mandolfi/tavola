import { ImageResponse } from "next/og";

/** Apple touch icon: apple-icon only supports jpg/png, so generate the
 * CR37 target mark as PNG in code (no binary assets in the repo). */
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#F9F4E8",
        }}
      >
        <div
          style={{
            width: 152,
            height: 152,
            borderRadius: "50%",
            background: "#2D4335",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <div
            style={{
              width: 76,
              height: 76,
              borderRadius: "50%",
              background: "#F9F4E8",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <div style={{ width: 34, height: 34, borderRadius: "50%", background: "#AE5C39" }} />
          </div>
        </div>
      </div>
    ),
    { ...size },
  );
}
