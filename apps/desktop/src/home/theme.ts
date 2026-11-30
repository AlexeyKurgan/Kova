import { createTheme } from "@mantine/core";

export const homeTheme = createTheme({
  primaryColor: "kova",
  primaryShade: 6,
  fontFamily: 'Inter, "Segoe UI", system-ui, sans-serif',
  headings: {
    fontFamily: 'Inter, "Segoe UI", system-ui, sans-serif',
    fontWeight: "600",
  },
  defaultRadius: "md",
  components: {
    Button: {
      defaultProps: {
        autoContrast: true,
      },
    },
    ActionIcon: {
      defaultProps: {
        autoContrast: true,
      },
    },
  },
  colors: {
    kova: [
      "#fff8ed",
      "#f8ecd9",
      "#efd7b3",
      "#e5c188",
      "#dca95f",
      "#d49a45",
      "#d8a657",
      "#b77f33",
      "#9a682a",
      "#7c5322",
    ],
    dark: [
      "#0a0c10",
      "#0d1015",
      "#11151b",
      "#171d26",
      "#1c232d",
      "#232b36",
      "#2c3644",
      "#3a4658",
      "#55637a",
      "#8a94a6",
    ],
  },
});
