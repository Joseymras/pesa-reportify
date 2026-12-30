/** Read all rows for a full export/detail, honoring even a reduced Data API cap. */
export async function readAll<T>(fetchPage:(offset:number)=>PromiseLike<{data:T[]|null;error:unknown}>):Promise<T[]> {const rows:T[]=[];for(;;){const {data,error}=await fetchPage(rows.length);if(error)throw error;if(!data?.length)return rows;rows.push(...data);}}
