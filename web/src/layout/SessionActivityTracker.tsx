import { useEffect } from "react";
import { useNavigate } from "react-router";
import {
	clearUserActivity,
	getLastUserActivity,
	isUserActive,
	recordUserActivity,
	USER_IDLE_TIMEOUT,
} from "../sessionActivity";
import { getSupabaseClient } from "../supabase";

export function SessionActivityTracker() {
	const navigate = useNavigate();

	useEffect(() => {
		let timeoutId: number | undefined;
		let signedIn = false;

		async function signOutIdleUser() {
			clearUserActivity();
			await getSupabaseClient().auth.signOut();
			navigate("/");
		}

		function startSignoutTimer() {
			window.clearTimeout(timeoutId);

			const lastActivity = getLastUserActivity();
			const timeSinceLastActivity = lastActivity
				? Date.now() - lastActivity
				: 0;
			const timeRemaining = USER_IDLE_TIMEOUT - timeSinceLastActivity;

			if (timeRemaining > 0) {
				timeoutId = window.setTimeout(signOutIdleUser, timeRemaining);
			}
		}

		function handleActivity() {
			if (!signedIn) return;
			recordUserActivity();
			startSignoutTimer();
		}

		async function startSession() {
			const {
				data: { user },
			} = await getSupabaseClient().auth.getUser();

			if (!user) return;

			signedIn = true;

			if (getLastUserActivity() === null && isUserActive()) {
				signOutIdleUser();
				return;
			}

			if (getLastUserActivity() === null) {
				recordUserActivity();
			}

			startSignoutTimer();
			window.addEventListener("mousemove", handleActivity);
			window.addEventListener("keydown", handleActivity);
			window.addEventListener("scroll", handleActivity);
			window.addEventListener("resize", handleActivity);
			window.addEventListener("blur", handleActivity);
			window.addEventListener("click", handleActivity);
		}

		void startSession();

		return () => {
			window.removeEventListener("mousemove", handleActivity);
			window.removeEventListener("keydown", handleActivity);
			window.removeEventListener("scroll", handleActivity);
			window.removeEventListener("resize", handleActivity);
			window.removeEventListener("blur", handleActivity);
			window.removeEventListener("click", handleActivity);
			window.clearTimeout(timeoutId);
		};
	}, [navigate]);

	return null;
}
