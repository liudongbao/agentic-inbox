import { Pagination } from "@cloudflare/kumo";
import { useInboxLocale } from "~/lib/inbox-locale";

export default function MailPagination({ page, setPage, perPage, totalCount }: { page: number; setPage: (page: number) => void; perPage: number; totalCount: number }) {
	const { locale } = useInboxLocale();
	if (locale !== "zh-CN") return <Pagination {...{ page, setPage, perPage, totalCount }} />;
	return <Pagination {...{ page, setPage, perPage, totalCount }} className="flex-wrap" labels={{
		navigation: "分页", firstPage: "第一页", previousPage: "上一页", nextPage: "下一页",
		lastPage: "最后一页", pageNumber: "页码", pageSize: "每页数量",
	}}>
		<Pagination.Info>{({ pageShowingRange }) => `第 ${pageShowingRange} 项，共 ${totalCount} 项`}</Pagination.Info>
		<Pagination.Controls />
	</Pagination>;
}
