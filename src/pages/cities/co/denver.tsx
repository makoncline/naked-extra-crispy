import { getCityGuideProps } from "@/server/cityGuide";

export { CityGuide as default } from "@/components/CityGuide";

export function getStaticProps() {
  return getCityGuideProps("denver");
}
