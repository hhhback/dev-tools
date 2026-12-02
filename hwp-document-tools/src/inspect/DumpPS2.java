import kr.dogfoot.hwplib.object.HWPFile;
import kr.dogfoot.hwplib.object.docinfo.ParaShape;
import kr.dogfoot.hwplib.reader.HWPReader;
public class DumpPS2 {
    public static void main(String[] a) throws Exception {
        HWPFile hwp = HWPReader.fromFile(a[0]);
        int[] want = {0, 20, 21, 22, 23, 24, 25};
        for (int i : want) {
            ParaShape p = hwp.getDocInfo().getParaShapeList().get(i);
            System.out.printf("ps=%-3d align=%-8s L=%-5d R=%-5d ind=%-6d 위=%-5d 아래=%-5d 줄간격=%d(%s) 탭=%d 글머리=%d%n",
                i, p.getProperty1().getAlignment(), p.getLeftMargin(), p.getRightMargin(), p.getIndent(),
                p.getTopParaSpace(), p.getBottomParaSpace(), p.getLineSpace(),
                p.getProperty1().getLineSpaceSort(), p.getTabDefId(), p.getParaHeadId());
        }
    }
}
