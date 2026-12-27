export const USER_IDLE_TIMEOUT = 1000 * 60 * 60;

const STORAGE_KEY = "lastUserActivity";

export function recordUserActivity(now: number = Date.now()) {
	localStorage.setItem(STORAGE_KEY, now.toString());
}

export function clearUserActivity() {
	localStorage.removeItem(STORAGE_KEY);
}

export function getLastUserActivity(): number | null {
	const lastActivity = localStorage.getItem(STORAGE_KEY);
	return lastActivity ? parseInt(lastActivity) : null;
}

export function isUserActive(now: number = Date.now()): boolean {
	const lastActivity = getLastUserActivity();
	return lastActivity ? now - lastActivity < USER_IDLE_TIMEOUT : false;
}
