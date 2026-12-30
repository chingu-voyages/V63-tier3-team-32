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

const ACTIVITY_EVENTS = [
	"mousemove",
	"keydown",
	"scroll",
	"resize",
	"blur",
	"click",
] as const satisfies ReadonlyArray<keyof WindowEventMap>;

export function SessionActivityTracker() {
	const navigate = useNavigate();

	useEffect(() => {
		const { auth } = getSupabaseClient();
		let timeoutId: number | undefined;
		let isSignedIn = false;

		async function signOutIdleUser() {
			stopTracking();
			clearUserActivity();
			await auth.signOut();
			navigate("/");
		}

		function startSignOutTimer(lastActivity: number) {
			window.clearTimeout(timeoutId);
			const timeRemaining = USER_IDLE_TIMEOUT - (Date.now() - lastActivity);
			// Supabase auth calls belong outside the onAuthStateChange callback.
			timeoutId = window.setTimeout(
				signOutIdleUser,
				Math.max(timeRemaining, 0),
			);
		}

		function handleActivity() {
			const now = Date.now();
			recordUserActivity(now);
			startSignOutTimer(now);
		}

		function startTracking() {
			isSignedIn = true;
			const lastActivity = getLastUserActivity();

			if (lastActivity !== null && !isUserActive()) {
				startSignOutTimer(lastActivity);
				return;
			}

			const activity = lastActivity ?? Date.now();
			if (lastActivity === null) recordUserActivity(activity);
			startSignOutTimer(activity);
			for (const eventName of ACTIVITY_EVENTS) {
				window.addEventListener(eventName, handleActivity);
			}
		}

		function stopTracking() {
			isSignedIn = false;
			window.clearTimeout(timeoutId);
			for (const eventName of ACTIVITY_EVENTS) {
				window.removeEventListener(eventName, handleActivity);
			}
		}

		const {
			data: { subscription },
		} = auth.onAuthStateChange((_event, session) => {
			if (!session) {
				stopTracking();
				// A leftover time would count against the next sign-in.
				clearUserActivity();
				return;
			}
			if (!isSignedIn) startTracking();
		});

		return () => {
			subscription.unsubscribe();
			stopTracking();
		};
	}, [navigate]);

	return null;
}
