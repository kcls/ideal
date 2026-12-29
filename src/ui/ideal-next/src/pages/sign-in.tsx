import { AppVersion, Brand } from "@/components/sidebar"
import { SignInPage } from "@/odo/sign-in-page"

export { loader } from "@/odo/sign-in-page"

/** odo's sign-in page, under this app's name. */
export default function SignIn() {
  return (
    <SignInPage
      brand={
        <>
          <Brand />
          <AppVersion />
        </>
      }
    />
  )
}
