// Modified from Cloudflare Agentic Inbox by the liudongbao fork.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import api, { ApiError } from "~/services/api";
import { queryKeys } from "./keys";
import type { ReplyTemplate, SupportState } from "../../shared/support-workflow";

export function useReplyTemplates(mailboxId: string | undefined) {
	return useQuery({
		queryKey: ["reply-templates", mailboxId],
		queryFn: ({ signal }) => api.listReplyTemplates(mailboxId!, signal),
		enabled: Boolean(mailboxId),
	});
}

export function useChangeReplyTemplate(mailboxId: string) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: async (action: { save: ReplyTemplate } | { delete: string }): Promise<ReplyTemplate | void> => "save" in action
			? api.saveReplyTemplate(mailboxId, action.save)
			: api.deleteReplyTemplate(mailboxId, action.delete),
		onSuccess: () => queryClient.invalidateQueries({ queryKey: ["reply-templates", mailboxId] }),
	});
}

export function useSupportQueue(mailboxId: string | undefined, state: SupportState, page = 1) {
	return useQuery({
		queryKey: ["support-queue", mailboxId, state, page],
		queryFn: ({ signal }) => api.getSupportQueue(mailboxId!, state, page, signal),
		staleTime: 90_000,
		refetchInterval: 120_000,
		enabled: Boolean(mailboxId),
	});
}

export function useSupportState(mailboxId: string | undefined, emailId: string | undefined) {
	const queryClient = useQueryClient();
	const key = ["support-state", mailboxId, emailId];
	const query = useQuery({
		queryKey: key,
		queryFn: ({ signal }) => api.getSupportState(mailboxId!, emailId!, signal),
		enabled: Boolean(mailboxId && emailId),
	});
	const mutation = useMutation({
		mutationFn: ({ state, revision }: { state: SupportState; revision: string | null }) => api.setSupportState(mailboxId!, emailId!, state, revision),
		onSettled: async (_data, error) => {
			if (error instanceof ApiError && error.status === 409) {
				await queryClient.invalidateQueries({ queryKey: ["emails", mailboxId] });
			}
			await Promise.all([
				queryClient.invalidateQueries({ queryKey: ["support-state", mailboxId] }),
				queryClient.invalidateQueries({ queryKey: ["support-queue", mailboxId] }),
				queryClient.invalidateQueries({ queryKey: [...queryKeys.folders.list(mailboxId!), "support"] }),
			]);
		},
	});
	return { query, mutation };
}
