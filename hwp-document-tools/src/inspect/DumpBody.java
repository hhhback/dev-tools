import kr.dogfoot.hwplib.object.HWPFile;
import kr.dogfoot.hwplib.object.bodytext.Section;
import kr.dogfoot.hwplib.object.bodytext.paragraph.*;
import kr.dogfoot.hwplib.reader.HWPReader;
public class DumpBody {
    public static void main(String[] a) throws Exception {
        HWPFile hwp = HWPReader.fromFile(a[0]);
        System.out.println("sections=" + hwp.getBodyText().getSectionList().size());
        System.out.println("paraShapes=" + hwp.getDocInfo().getParaShapeList().size()
            + " charShapes=" + hwp.getDocInfo().getCharShapeList().size()
            + " binData=" + hwp.getDocInfo().getBinDataList().size()
            + " borderFills=" + hwp.getDocInfo().getBorderFillList().size());
        int si=0;
        for (Section s : hwp.getBodyText().getSectionList()) {
            int i=0;
            for (Paragraph p : s.getParagraphs()) {
                String t = p.getText()!=null ? p.getText().getNormalString(0) : "";
                long cs = -1;
                if (p.getCharShape()!=null && !p.getCharShape().getPositonShapeIdPairList().isEmpty())
                    cs = p.getCharShape().getPositonShapeIdPairList().get(0).getShapeId();
                int nctrl = p.getControlList()==null?0:p.getControlList().size();
                int nls = p.getLineSeg()==null?0:p.getLineSeg().getLineSegItemList().size();
                System.out.println(String.format("s%d p%03d ps=%-3d cs=%-3d ctrl=%d ls=%d :: %s",
                    si, i, p.getHeader().getParaShapeId(), cs, nctrl, nls,
                    t.replaceAll("\\s+"," ")));
                i++;
            }
            si++;
        }
    }
}
