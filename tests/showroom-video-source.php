<?php
if (!defined('WP_CLI') || !WP_CLI || wp_get_environment_type() !== 'local') { exit; }
$template=get_block_template(get_stylesheet().'//archive-itmar_showroom','wp_template');
if (!$template) { WP_CLI::error('Showroom archive not found'); }
$content=!empty($template->wp_id)?get_post_field('post_content',$template->wp_id):$template->content;
$rows=[];
$walk=function($blocks,$path=[])use(&$walk,&$rows){foreach($blocks as $i=>$b){if(!$b['blockName'])continue;$rows[]=['path'=>array_merge($path,[$i]),'name'=>$b['blockName'],'attrs'=>$b['attrs']];$walk($b['innerBlocks'],array_merge($path,[$i]));}};
$walk(parse_blocks($content));
$result=['id'=>$template->wp_id??0,'slug'=>$template->id,'hash'=>hash('sha256',$content),'content'=>$content,'blocks'=>$rows,'url'=>get_post_type_archive_link('itmar_showroom')];
wp_mkdir_p(__DIR__.'/output');file_put_contents(__DIR__.'/output/showroom-video-source.json',wp_json_encode($result,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES));
echo wp_json_encode(['id'=>$result['id'],'hash'=>$result['hash'],'url'=>$result['url'],'videoBlocks'=>array_values(array_filter($rows,static fn($b)=>$b['name']==='core/video'))],JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES);
